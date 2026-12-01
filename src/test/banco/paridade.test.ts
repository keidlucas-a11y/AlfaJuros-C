// @vitest-environment node
/**
 * O cálculo da tela (src/lib/juros.ts) e o do banco (RPCs) precisam dar EXATAMENTE
 * o mesmo resultado. Aqui geramos centenas de casos aleatórios (semente fixa) e
 * comparamos centavo por centavo.
 */
import { centavos, type Centavos } from '@/lib/dinheiro';
import { adicionarDias, dataISO, type DataISO } from '@/lib/datas';
import { gerarVencimentos, type Periodicidade } from '@/lib/cronograma';
import {
  aplicarTaxa,
  calcularAcordo,
  calcularContrato,
  calcularEncargos,
  calcularPagamento,
  type ModoPagamento,
  type ParcelaParaPagamento,
  type RegraAtraso,
  valorDoModo,
} from '@/lib/juros';
import { criarBancoLocal, type BancoLocal } from './bancoLocal';
import { chave, criarCliente, criarEmprestimo, pagar, parcelas, type ParcelaBanco } from './cenarios';

/** Gerador pseudoaleatório com semente (resultados reproduzíveis). */
function aleatorio(semente: number) {
  let s = semente >>> 0;
  const prox = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    inteiro: (min: number, max: number) => min + Math.floor(prox() * (max - min + 1)),
    taxa: () => Math.round(prox() * 600000) / 10000, // 0 a 60%, até 4 casas
    escolher: <T,>(lista: readonly T[]) => lista[Math.floor(prox() * lista.length)]!,
    chance: (p: number) => prox() < p,
  };
}

let b: BancoLocal;
let usuario: string;

beforeAll(async () => {
  b = await criarBancoLocal();
  usuario = await b.criarUsuario('paridade@teste.com');
}, 60_000);

it('aplicar_taxa: SQL == TypeScript', async () => {
  const r = aleatorio(1);
  const casos = Array.from({ length: 300 }, () => [r.inteiro(0, 50_000_000), r.taxa()] as const);
  const sql = await b.consultar<{ v: number }>(
    usuario,
    `SELECT public.aplicar_taxa((e.x ->> 'valor')::bigint, (e.x ->> 'taxa')::numeric) AS v
     FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS e(x, n) ORDER BY e.n`,
    [JSON.stringify(casos.map(([valor, taxa]) => ({ valor, taxa })))],
  );
  expect(sql.map((l) => Number(l.v))).toEqual(casos.map(([v, t]) => aplicarTaxa(centavos(v), t)));
});

it('calcular_encargos: SQL == TypeScript em 400 cenários', async () => {
  const r = aleatorio(2);
  const casos = Array.from({ length: 400 }, () => {
    const vencimento = adicionarDias(dataISO('2024-01-01'), r.inteiro(0, 400));
    const desde = r.chance(0.4) ? adicionarDias(vencimento, r.inteiro(-10, 90)) : null;
    const regra: RegraAtraso = {
      multaTipo: r.escolher(['VALOR', 'PERCENTUAL'] as const),
      multaValor: centavos(r.inteiro(0, 5000)),
      multaPercentual: Math.round(r.taxa() * 100) / 1000,
      jurosAtrasoPercentual: r.taxa(),
    };
    return {
      parcela: {
        vencimento,
        encargosDesde: desde,
        encargosAbatidos: centavos(r.chance(0.3) ? r.inteiro(0, 50000) : 0),
        saldo: centavos(r.inteiro(0, 2_000_000)),
      },
      regra,
      data: adicionarDias(vencimento, r.inteiro(-20, 400)),
    };
  });
  const entrada = casos.map((c) => ({
    saldo: c.parcela.saldo,
    venc: c.parcela.vencimento,
    desde: c.parcela.encargosDesde,
    abat: c.parcela.encargosAbatidos,
    mt: c.regra.multaTipo,
    mv: c.regra.multaValor,
    mp: c.regra.multaPercentual,
    jp: c.regra.jurosAtrasoPercentual,
    data: c.data,
  }));
  const sql = await b.consultar<Record<string, number>>(
    usuario,
    `SELECT e.dias, e.meses, e.multa_bruta, e.juros_brutos, e.multa, e.juros
     FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS j(x, n)
     CROSS JOIN LATERAL public.calcular_encargos(
       (j.x ->> 'saldo')::bigint, (j.x ->> 'venc')::date, (j.x ->> 'desde')::date, (j.x ->> 'abat')::bigint,
       j.x ->> 'mt', (j.x ->> 'mv')::bigint, (j.x ->> 'mp')::numeric, (j.x ->> 'jp')::numeric, (j.x ->> 'data')::date) e
     ORDER BY j.n`,
    [JSON.stringify(entrada)],
  );
  const ts = casos.map((c) => {
    const e = calcularEncargos(c.parcela, c.regra, c.data);
    return { dias: e.dias, meses: e.meses, multa_bruta: e.multaBruta, juros_brutos: e.jurosBrutos, multa: e.multa, juros: e.juros };
  });
  expect(sql.map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, Number(v)])))).toEqual(ts);
});

/** Converte a parcela do banco para o formato do cálculo em TypeScript. */
function paraTS(p: ParcelaBanco): ParcelaParaPagamento {
  const saldoJuros = centavos(p.valor_juros - p.pago_juros);
  const saldoPrincipal = centavos(p.valor_principal - p.pago_principal);
  return {
    vencimento: dataISO(p.vencimento),
    vencimentoOriginal: dataISO(p.vencimento_original),
    encargosDesde: p.encargos_desde ? dataISO(p.encargos_desde) : null,
    encargosAbatidos: centavos(Number(p.encargos_abatidos)),
    rolagens: p.rolagens,
    jurosParcela: centavos(p.valor_juros),
    saldoJuros,
    saldoPrincipal,
    saldo: centavos(saldoJuros + saldoPrincipal),
  };
}

it('contratos e sequências de pagamentos: banco == simulação em TypeScript', async () => {
  const r = aleatorio(3);
  const cliente = await criarCliente(b, usuario);
  for (let caso = 0; caso < 25; caso++) {
    const valor = centavos(r.inteiro(1000, 5_000_000));
    const taxa = r.taxa();
    const qtd = r.inteiro(1, 6);
    const periodicidade = r.escolher(['DIARIO', 'SEMANAL', 'QUINZENAL', 'MENSAL'] as const) as Periodicidade;
    const dataEmp = adicionarDias(dataISO('2024-01-01'), r.inteiro(0, 200));
    const primeiro = adicionarDias(dataEmp, r.inteiro(1, 40));
    const regra: RegraAtraso = {
      multaTipo: r.escolher(['VALOR', 'PERCENTUAL'] as const),
      multaValor: centavos(r.inteiro(0, 3000)),
      multaPercentual: Math.round(r.taxa() * 100) / 1000,
      jurosAtrasoPercentual: r.taxa(),
    };
    const { emprestimo_id } = await b.rpc<{ emprestimo_id: string }>(usuario, 'criar_emprestimo', {
      p_chave: crypto.randomUUID(),
      p_cliente_id: cliente,
      p_valor: valor,
      p_taxa: taxa,
      p_quantidade_parcelas: qtd,
      p_periodicidade: periodicidade,
      p_data_emprestimo: dataEmp,
      p_primeiro_vencimento: primeiro,
      p_multa_tipo: regra.multaTipo,
      p_multa_valor: regra.multaValor,
      p_multa_percentual: regra.multaPercentual,
      p_juros_atraso: regra.jurosAtrasoPercentual,
    });

    // O contrato gerado no banco é igual ao do TypeScript
    const contrato = calcularContrato(valor, taxa, qtd);
    const vencimentos = gerarVencimentos(primeiro, qtd, periodicidade);
    let ps = await parcelas(b, usuario, emprestimo_id);
    expect(ps.map((p) => [p.valor, p.valor_principal, p.valor_juros, p.vencimento])).toEqual(
      contrato.parcelas.map((p, i) => [p.valor, p.principal, p.juros, vencimentos[i]]),
    );

    // Sequência aleatória de pagamentos na primeira parcela
    let data: DataISO = dataEmp;
    for (let passo = 0; passo < 6; passo++) {
      ps = await parcelas(b, usuario, emprestimo_id);
      const alvo = ps[0]!;
      if (alvo.status === 'PAGA') break;
      data = adicionarDias(data, r.inteiro(0, 50));
      const modo = r.escolher(['TOTAL', 'JUROS', 'PARCIAL', 'PARCIAL'] as const) as ModoPagamento;
      const isentarMulta = r.chance(0.2);
      const isentarJuros = r.chance(0.2);
      const parcelaTS = paraTS(alvo);
      const encargos = calcularEncargos(parcelaTS, regra, data);
      const maximo = valorDoModo(parcelaTS, encargos, { modo: 'PARCIAL', isentarMulta, isentarJuros });
      const valorParcial: Centavos | undefined = modo === 'PARCIAL' ? centavos(r.inteiro(1, Math.max(1, maximo))) : undefined;
      if (modo === 'JUROS' && parcelaTS.jurosParcela + encargos.total === 0) continue;

      const esperado = calcularPagamento(parcelaTS, regra, data, { modo, valor: valorParcial, isentarMulta, isentarJuros });
      const real = await pagar(b, usuario, alvo.id, modo, data, {
        p_valor: valorParcial ?? esperado.valor,
        p_isentar_multa: isentarMulta,
        p_isentar_juros: isentarJuros,
      });
      expect(real).toMatchObject({
        valor: esperado.valor,
        multa_paga: esperado.multaPaga,
        juros_atraso_pago: esperado.jurosAtrasoPago,
        juros_rolagem_pago: esperado.jurosRolagemPago,
        juros_contrato_pago: esperado.jurosContratoPago,
        principal_pago: esperado.principalPago,
        multa_isenta: esperado.multaIsenta,
        juros_isento: esperado.jurosIsento,
        parcela_quitada: esperado.depois.quitada,
        vencimento: esperado.depois.vencimento,
      });
      const [depois] = await parcelas(b, usuario, emprestimo_id);
      expect(paraTS(depois!)).toMatchObject({
        vencimento: esperado.depois.vencimento,
        rolagens: esperado.depois.rolagens,
        encargosDesde: esperado.depois.encargosDesde,
        encargosAbatidos: esperado.depois.encargosAbatidos,
        saldoJuros: esperado.depois.saldoJuros,
        saldoPrincipal: esperado.depois.saldoPrincipal,
      });
    }
  }
  // Garante que o teste exercitou de fato vários pagamentos (com atraso, rolagem e parcial).
  const [resumo] = await b.consultar<Record<string, number>>(
    usuario,
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE modo = 'JUROS')::int AS rolagens,
            count(*) FILTER (WHERE modo = 'PARCIAL')::int AS parciais,
            count(*) FILTER (WHERE dias_atraso > 30)::int AS com_juros_atraso,
            count(*) FILTER (WHERE multa_isenta + juros_isento > 0)::int AS com_isencao
     FROM pagamentos`,
  );
  expect(resumo!.total).toBeGreaterThan(60);
  expect(resumo!.rolagens).toBeGreaterThan(5);
  expect(resumo!.parciais).toBeGreaterThan(10);
  expect(resumo!.com_juros_atraso).toBeGreaterThan(5);
  expect(resumo!.com_isencao).toBeGreaterThan(5);
}, 120_000);

it('acordos: dívida, parcelas e taxa do banco == cálculo da tela', async () => {
  const r = aleatorio(4);
  for (let caso = 0; caso < 30; caso++) {
    const cliente = await criarCliente(b, usuario, `Acordo ${caso}`);
    const regra: RegraAtraso = { multaTipo: 'VALOR', multaValor: centavos(r.inteiro(0, 2000)), multaPercentual: 0, jurosAtrasoPercentual: r.taxa() };
    const ids: string[] = [];
    for (let i = 0, n = r.inteiro(1, 3); i < n; i++) {
      const e = await criarEmprestimo(b, usuario, cliente, {
        valor: r.inteiro(1000, 3_000_000),
        taxa: r.taxa(),
        parcelas: r.inteiro(1, 5),
        periodicidade: r.escolher(['SEMANAL', 'QUINZENAL', 'MENSAL'] as const),
        data: '2025-01-10',
        primeiroVencimento: adicionarDias(dataISO('2025-01-10'), r.inteiro(1, 40)),
        extra: { p_multa_tipo: 'VALOR', p_multa_valor: regra.multaValor, p_juros_atraso: regra.jurosAtrasoPercentual },
      });
      if (r.chance(0.4)) {
        const [p] = await parcelas(b, usuario, e.emprestimo_id);
        await pagar(b, usuario, p!.id, 'PARCIAL', '2025-01-12', { p_valor: r.inteiro(1, Math.max(1, p!.valor - 1)) });
      }
      ids.push(e.emprestimo_id);
    }
    const data = adicionarDias(dataISO('2025-01-12'), r.inteiro(0, 200));

    // Cálculo da tela: dívida e capital na data.
    let divida = 0;
    let capital = 0;
    for (const id of ids) {
      for (const p of (await parcelas(b, usuario, id)).filter((x) => x.status === 'EM_ABERTO' || x.status === 'PARCIAL')) {
        const ts = paraTS(p);
        divida += ts.saldo + calcularEncargos(ts, regra, data).total;
        capital += ts.saldoPrincipal;
      }
    }
    const valorTotal = centavos(Math.max(2, divida + r.inteiro(-Math.floor(divida / 2), Math.floor(divida / 3))));
    const entrada = centavos(r.chance(0.5) ? r.inteiro(0, valorTotal - 1) : 0);
    const qtd = r.inteiro(1, 12);
    const esperado = calcularAcordo(centavos(capital), valorTotal, entrada, qtd);

    const res = await b.rpc<{ emprestimo_id: string; divida_original: number }>(usuario, 'criar_acordo', {
      p_chave: chave(),
      p_emprestimo_ids: ids,
      p_valor_total: valorTotal,
      p_entrada: entrada,
      p_quantidade_parcelas: qtd,
      p_periodicidade: 'MENSAL',
      p_primeiro_vencimento: adicionarDias(data, 30),
      p_data: data,
    });
    expect(Number(res.divida_original)).toBe(divida);
    const novas = await parcelas(b, usuario, res.emprestimo_id);
    expect(novas.map((p) => [p.valor, p.valor_principal, p.valor_juros])).toEqual(esperado.parcelas.map((p) => [p.valor, p.principal, p.juros]));
    const [contrato] = await b.consultar<{ taxa_juros: string; valor_principal: number; valor_juros: number }>(
      usuario,
      'SELECT taxa_juros, valor_principal, valor_juros FROM emprestimos WHERE id = $1',
      [res.emprestimo_id],
    );
    expect({ taxa: Number(contrato!.taxa_juros), principal: Number(contrato!.valor_principal), juros: Number(contrato!.valor_juros) }).toEqual({
      taxa: esperado.taxa,
      principal: esperado.principal,
      juros: esperado.juros,
    });
  }
}, 120_000);

it('brique: venda (total, custo e parcelas) do banco == cálculo da tela', async () => {
  const { calcularVenda, custoProporcional } = await import('@/features/brique/brique');
  const r = aleatorio(5);
  for (let caso = 0; caso < 40; caso++) {
    const quantidade = r.inteiro(1, 20);
    const produto = await b.rpc<{ produto_id: string }>(usuario, 'criar_produto_brique', {
      p_chave: chave(),
      p_nome: `Produto ${caso}`,
      p_quantidade: quantidade,
      p_custo_unitario: r.inteiro(0, 500_000),
      p_frete: r.chance(0.5) ? r.inteiro(0, 10_000) : 0,
      p_outras_despesas: r.chance(0.3) ? r.inteiro(0, 5_000) : 0,
      p_data_compra: '2025-01-05',
    });
    const [prod] = await b.consultar<{ custo_total: number; quantidade: number }>(usuario, 'SELECT custo_total, quantidade FROM brique_produtos WHERE id = $1', [
      produto.produto_id,
    ]);
    const qtd = r.inteiro(1, quantidade);
    const preco = r.inteiro(100, 800_000);
    const desconto = r.chance(0.3) ? r.inteiro(0, Math.floor((qtd * preco) / 2)) : 0;
    const parcelado = r.chance(0.6);
    const bruto = qtd * preco - desconto;
    const entrada = parcelado && r.chance(0.5) ? r.inteiro(0, bruto - 1) : 0;
    const taxa = parcelado ? r.taxa() : 0;
    const parcelas = r.inteiro(1, 12);
    const esperado = calcularVenda({
      quantidade: qtd,
      precoUnitario: centavos(preco),
      desconto: centavos(desconto),
      tipo: parcelado ? 'PARCELADO' : 'A_VISTA',
      entrada: centavos(entrada),
      taxa,
      parcelas,
    });
    const venda = await b.rpc<{ venda_id: string; valor_total: number }>(usuario, 'vender_brique', {
      p_chave: chave(),
      p_produto_id: produto.produto_id,
      p_quantidade: qtd,
      p_preco_unitario: preco,
      p_tipo_pagamento: parcelado ? 'PARCELADO' : 'A_VISTA',
      p_forma: 'PIX',
      p_cliente_nome: 'Comprador',
      p_data: '2025-01-10',
      p_desconto: desconto,
      ...(parcelado
        ? { p_entrada: entrada, p_taxa_juros: taxa, p_quantidade_parcelas: parcelas, p_periodicidade: 'MENSAL', p_primeiro_vencimento: '2025-02-10' }
        : {}),
    });
    expect(Number(venda.valor_total)).toBe(esperado.total);
    const [v] = await b.consultar<{ custo_proporcional: number }>(usuario, 'SELECT custo_proporcional FROM brique_vendas WHERE id = $1', [venda.venda_id]);
    expect(Number(v!.custo_proporcional)).toBe(custoProporcional({ custo_total: Number(prod!.custo_total), quantidade: Number(prod!.quantidade) }, qtd));
    const ps = await b.consultar<{ valor: number }>(usuario, 'SELECT valor FROM brique_parcelas WHERE venda_id = $1 ORDER BY numero', [venda.venda_id]);
    expect(ps.map((p) => Number(p.valor))).toEqual(esperado.parcelas);
  }
}, 120_000);
