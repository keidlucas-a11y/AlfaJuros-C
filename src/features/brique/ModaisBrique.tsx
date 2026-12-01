import { useMemo, useState, type ReactNode } from 'react';
import { Botao } from '@/components/ui/Botao';
import { CampoMascara, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { gerarVencimentos, ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { ehDataISOValida, formatarDataBR, hoje, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraTelefone, parsePercentualBR } from '@/lib/formatacao';
import { SeletorCliente } from '@/features/clientes/SeletorCliente';
import { primeiroVencimentoPadrao } from '@/features/emprestimos/PaginaNovoEmprestimo';
import { FORMAS_PAGAMENTO } from '@/features/emprestimos/rotulos';
import { useCriarProduto, useReceberParcela, useVenderProduto } from './api';
import { calcularVenda, custoProporcional, type ParcelaBrique, type Produto, type Venda, type VendaCalculada } from './brique';

const PERIODICIDADES = Object.entries(ROTULO_PERIODICIDADE).map(([valor, rotulo]) => ({ valor, rotulo }));

function Rodape({ aoFechar, ocupado, children }: { aoFechar: () => void; ocupado: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-borda pt-4 sm:flex-row sm:justify-end">
      <Botao variante="secundario" onClick={aoFechar} disabled={ocupado}>
        Cancelar
      </Botao>
      {children}
    </div>
  );
}

function Erro({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo">
      {texto}
    </p>
  );
}

function Linha({ rotulo, valor, forte, className }: { rotulo: string; valor: number; forte?: boolean; className?: string }) {
  return (
    <div className={cn('flex justify-between py-1', forte && 'border-t border-borda pt-2 font-bold', className)}>
      <dt className={forte ? undefined : 'text-texto-suave'}>{rotulo}</dt>
      <dd>
        {valor < 0 && '− '}
        <Valor centavos={centavos(Math.abs(valor))} />
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Novo produto (compra)

export function ModalNovoProduto({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Novo produto" descricao="Registra a compra. O custo sai do caixa." largura="md">
      {aberto && <FormularioProduto aoFechar={aoFechar} />}
    </Modal>
  );
}

function FormularioProduto({ aoFechar }: { aoFechar: () => void }) {
  const criar = useCriarProduto();
  const avisos = useAvisos();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [custo, setCusto] = useState<Centavos | null>(null);
  const [frete, setFrete] = useState<Centavos | null>(null);
  const [despesas, setDespesas] = useState<Centavos | null>(null);
  const [alvo, setAlvo] = useState<Centavos | null>(null);
  const [data, setData] = useState<string>(hoje());
  const [forma, setForma] = useState('PIX');
  const [fornecedor, setFornecedor] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const qtd = Number(quantidade);
  const qtdValida = Number.isInteger(qtd) && qtd >= 1 && qtd <= 100000;
  const dataValida = ehDataISOValida(data) && data <= hoje();
  const total = qtdValida ? (custo ?? 0) * qtd + (frete ?? 0) + (despesas ?? 0) : 0;
  const unitarioReal = qtdValida && total > 0 ? custoProporcional({ custo_total: total, quantidade: qtd }, 1) : 0;
  const margem = alvo && unitarioReal > 0 ? ((alvo - unitarioReal) / unitarioReal) * 100 : null;
  const valido = nome.trim().length > 0 && qtdValida && custo !== null && dataValida;

  const enviar = async () => {
    setErro(null);
    try {
      const r = await criar.mutateAsync({
        p_chave: chave,
        p_nome: nome.trim(),
        p_quantidade: qtd,
        p_custo_unitario: custo ?? 0,
        p_forma: forma,
        p_categoria: categoria.trim(),
        p_frete: frete ?? 0,
        p_outras_despesas: despesas ?? 0,
        p_preco_venda_alvo: alvo ?? 0,
        p_data_compra: data,
        ...(fornecedor.trim() ? { p_fornecedor: fornecedor.trim() } : {}),
      });
      setChave(crypto.randomUUID());
      avisos.sucesso(`Produto nº ${r.codigo} cadastrado.`);
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Produto" obrigatorio maxLength={150} placeholder="Ex.: iPhone 12 64GB" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus className="sm:col-span-2" />
        <CampoTexto rotulo="Categoria" placeholder="Ex.: Celular" maxLength={60} value={categoria} onChange={(e) => setCategoria(e.target.value)} />
        <CampoTexto
          rotulo="Quantidade"
          obrigatorio
          type="number"
          inputMode="numeric"
          min={1}
          value={quantidade}
          onChange={(e) => setQuantidade(e.target.value)}
          erro={qtdValida ? undefined : 'Quantidade inválida.'}
        />
        <CampoMoeda rotulo="Custo por unidade" obrigatorio valor={custo} aoMudar={setCusto} />
        <CampoMoeda rotulo="Preço de venda pretendido" valor={alvo} aoMudar={setAlvo} ajuda={margem !== null ? `Margem de ${margem.toFixed(0)}% sobre o custo real.` : undefined} />
        <CampoMoeda rotulo="Frete da compra" valor={frete} aoMudar={setFrete} />
        <CampoMoeda rotulo="Outras despesas da compra" valor={despesas} aoMudar={setDespesas} />
        <CampoTexto rotulo="Data da compra" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} erro={dataValida ? undefined : 'Data inválida ou no futuro.'} />
        <CampoSelecao rotulo="Pago com" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value)} />
        <CampoTexto rotulo="Fornecedor" maxLength={150} value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} className="sm:col-span-2" />
      </div>
      {total > 0 && (
        <dl className="rounded-2xl bg-superficie-2 p-4 text-sm">
          <Linha rotulo="Custo real por unidade" valor={unitarioReal} />
          <Linha rotulo="Sai do caixa" valor={total} forte />
        </dl>
      )}
      <Erro texto={erro} />
      <Rodape aoFechar={aoFechar} ocupado={criar.isPending}>
        <Botao onClick={enviar} carregando={criar.isPending} disabled={!valido}>
          Cadastrar compra
        </Botao>
      </Rodape>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vender

export function ModalVender({ produto, aoFechar }: { produto: Produto | null; aoFechar: () => void }) {
  return (
    <Modal aberto={produto !== null} aoFechar={aoFechar} titulo={produto ? `Vender ${produto.nome}` : 'Vender'} largura="lg">
      {produto && <FormularioVenda key={produto.id} produto={produto} aoFechar={aoFechar} />}
    </Modal>
  );
}

function FormularioVenda({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const vender = useVenderProduto();
  const avisos = useAvisos();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [compradorCadastrado, setCompradorCadastrado] = useState(true);
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [nomeComprador, setNomeComprador] = useState('');
  const [telefone, setTelefone] = useState('');
  const [quantidade, setQuantidade] = useState('1');
  const [preco, setPreco] = useState<Centavos | null>(produto.preco_venda_alvo > 0 ? centavos(produto.preco_venda_alvo) : null);
  const [desconto, setDesconto] = useState<Centavos | null>(null);
  const [freteVendedor, setFreteVendedor] = useState<Centavos | null>(null);
  const [tipo, setTipo] = useState<'A_VISTA' | 'PARCELADO'>('A_VISTA');
  const [entrada, setEntrada] = useState<Centavos | null>(null);
  const [taxaTexto, setTaxaTexto] = useState('0');
  const [parcelasTexto, setParcelasTexto] = useState('2');
  const [periodicidade, setPeriodicidade] = useState<Periodicidade>('MENSAL');
  const [data, setData] = useState<string>(hoje());
  const [vencimentoEditado, setVencimentoEditado] = useState<string | null>(null);
  const [forma, setForma] = useState('PIX');
  const [erro, setErro] = useState<string | null>(null);

  const qtd = Number(quantidade);
  const qtdValida = Number.isInteger(qtd) && qtd >= 1 && qtd <= produto.estoque;
  const taxa = parsePercentualBR(taxaTexto);
  const parcelas = Number(parcelasTexto);
  const dataValida = ehDataISOValida(data) && data <= hoje();
  const primeiroVencimento = vencimentoEditado ?? (dataValida ? primeiroVencimentoPadrao(data as DataISO, periodicidade) : '');
  const vencimentoValido = tipo === 'A_VISTA' || (ehDataISOValida(primeiroVencimento) && primeiroVencimento >= data);
  const comprador = compradorCadastrado ? Boolean(clienteId) : nomeComprador.trim().length > 0;

  const calculo = useMemo<{ venda: VendaCalculada | null; erro: string | null }>(() => {
    if (!qtdValida || preco === null || (tipo === 'PARCELADO' && (taxa === null || taxa > 1000))) return { venda: null, erro: null };
    try {
      return {
        venda: calcularVenda({ quantidade: qtd, precoUnitario: preco, desconto: desconto ?? centavos(0), tipo, entrada: entrada ?? centavos(0), taxa: taxa ?? 0, parcelas }),
        erro: null,
      };
    } catch (e) {
      return { venda: null, erro: e instanceof Error ? e.message : String(e) };
    }
  }, [qtdValida, preco, tipo, taxa, qtd, desconto, entrada, parcelas]);
  const venda = calculo.venda;
  const custo = qtdValida ? custoProporcional(produto, qtd) : 0;
  const lucro = venda ? venda.total - custo - (freteVendedor ?? 0) : 0;
  const vencimentos = venda && tipo === 'PARCELADO' && vencimentoValido ? gerarVencimentos(primeiroVencimento as DataISO, venda.parcelas.length, periodicidade) : [];
  const valido = Boolean(venda) && comprador && dataValida && vencimentoValido;

  const enviar = async () => {
    setErro(null);
    try {
      await vender.mutateAsync({
        p_chave: chave,
        p_produto_id: produto.id,
        p_quantidade: qtd,
        p_preco_unitario: preco!,
        p_tipo_pagamento: tipo,
        p_forma: forma,
        ...(compradorCadastrado ? { p_cliente_id: clienteId! } : { p_cliente_nome: nomeComprador.trim(), ...(telefone ? { p_cliente_telefone: telefone } : {}) }),
        p_data: data,
        p_desconto: desconto ?? 0,
        p_frete_vendedor: freteVendedor ?? 0,
        ...(tipo === 'PARCELADO'
          ? { p_entrada: entrada ?? 0, p_taxa_juros: taxa ?? 0, p_quantidade_parcelas: parcelas, p_periodicidade: periodicidade, p_primeiro_vencimento: primeiroVencimento }
          : {}),
      });
      setChave(crypto.randomUUID());
      avisos.sucesso('Venda registrada.');
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="grid gap-5 md:grid-cols-[1fr_260px]">
      <div className="flex flex-col gap-4">
        <div className="flex gap-1 rounded-xl bg-superficie-2 p-1" role="group" aria-label="Comprador">
          {[
            { v: true, r: 'Cliente cadastrado' },
            { v: false, r: 'Outra pessoa' },
          ].map((o) => (
            <button
              key={o.r}
              type="button"
              aria-pressed={compradorCadastrado === o.v}
              onClick={() => setCompradorCadastrado(o.v)}
              className={cn('flex-1 rounded-lg px-3 py-1.5 text-sm font-medium', compradorCadastrado === o.v ? 'bg-superficie shadow-sm' : 'text-texto-suave')}
            >
              {o.r}
            </button>
          ))}
        </div>
        {compradorCadastrado ? (
          <SeletorCliente rotulo="Comprador" obrigatorio valor={clienteId} aoMudar={(c) => setClienteId(c?.id ?? null)} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoTexto rotulo="Nome do comprador" obrigatorio maxLength={150} value={nomeComprador} onChange={(e) => setNomeComprador(e.target.value)} />
            <CampoMascara rotulo="Telefone" valor={telefone} aoMudar={setTelefone} mascara={mascaraTelefone} inputMode="tel" />
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <CampoTexto
            rotulo="Quantidade"
            type="number"
            inputMode="numeric"
            min={1}
            max={produto.estoque}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            ajuda={`Em estoque: ${produto.estoque}`}
            erro={qtdValida ? undefined : `De 1 a ${produto.estoque}.`}
          />
          <CampoMoeda rotulo="Preço por unidade" obrigatorio valor={preco} aoMudar={setPreco} />
          <CampoMoeda rotulo="Desconto" valor={desconto} aoMudar={setDesconto} />
          <CampoMoeda rotulo="Frete pago por você" valor={freteVendedor} aoMudar={setFreteVendedor} ajuda="Entra no lucro, não no caixa." />
          <CampoTexto rotulo="Data da venda" type="date" max={hoje()} value={data} onChange={(e) => setData(e.target.value)} erro={dataValida ? undefined : 'Data inválida ou no futuro.'} />
          <CampoSelecao rotulo="Forma" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value)} />
        </div>

        <div className="flex gap-1 rounded-xl bg-superficie-2 p-1" role="group" aria-label="Pagamento">
          {(['A_VISTA', 'PARCELADO'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tipo === t}
              onClick={() => setTipo(t)}
              className={cn('flex-1 rounded-lg px-3 py-1.5 text-sm font-medium', tipo === t ? 'bg-superficie shadow-sm' : 'text-texto-suave')}
            >
              {t === 'A_VISTA' ? 'À vista' : 'Parcelado'}
            </button>
          ))}
        </div>
        {tipo === 'PARCELADO' && (
          <div className="grid gap-4 sm:grid-cols-3">
            <CampoMoeda rotulo="Entrada" valor={entrada} aoMudar={setEntrada} />
            <CampoTexto rotulo="Juros (%)" inputMode="decimal" value={taxaTexto} onChange={(e) => setTaxaTexto(e.target.value)} ajuda="Taxa fechada sobre o que falta." erro={taxa === null ? 'Taxa inválida.' : undefined} />
            <CampoTexto rotulo="Parcelas" type="number" inputMode="numeric" min={1} max={120} value={parcelasTexto} onChange={(e) => setParcelasTexto(e.target.value)} />
            <CampoSelecao rotulo="Periodicidade" opcoes={PERIODICIDADES} value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value as Periodicidade)} />
            <CampoTexto
              rotulo="Primeiro vencimento"
              type="date"
              min={data}
              value={primeiroVencimento}
              onChange={(e) => setVencimentoEditado(e.target.value)}
              erro={vencimentoValido ? undefined : 'Não pode ser antes da venda.'}
            />
          </div>
        )}
        <Erro texto={calculo.erro ?? erro} />
      </div>

      <aside className="flex flex-col gap-3">
        <dl className="rounded-2xl bg-superficie-2 p-4 text-sm" aria-label="Resumo da venda">
          {venda ? (
            <>
              <Linha rotulo="Valor da venda" valor={venda.bruto} />
              {venda.juros > 0 && <Linha rotulo="Juros do parcelamento" valor={venda.juros} />}
              <Linha rotulo="Total" valor={venda.total} forte />
              <Linha rotulo="Custo do produto" valor={-custo} className="mt-2" />
              {(freteVendedor ?? 0) > 0 && <Linha rotulo="Frete" valor={-(freteVendedor ?? 0)} />}
              <Linha rotulo="Lucro" valor={lucro} forte className={lucro < 0 ? 'text-perigo' : 'text-sucesso'} />
              <p className="mt-2 text-xs text-texto-suave">
                Entra no caixa agora: {formatarBRL(tipo === 'A_VISTA' ? venda.total : (entrada ?? centavos(0)))}
              </p>
            </>
          ) : (
            <p className="text-texto-suave">Preencha quantidade e preço.</p>
          )}
        </dl>
        {vencimentos.length > 0 && venda && (
          <ol className="max-h-48 overflow-y-auto rounded-2xl border border-borda p-3 text-sm" aria-label="Parcelas da venda">
            {venda.parcelas.map((v, i) => (
              <li key={i} className="flex justify-between py-0.5">
                <span>
                  {i + 1}ª {formatarDataBR(vencimentos[i]!)}
                </span>
                <Valor centavos={v} />
              </li>
            ))}
          </ol>
        )}
        <Botao onClick={enviar} carregando={vender.isPending} disabled={!valido} larguraTotal>
          Registrar venda
        </Botao>
        <Botao variante="secundario" onClick={aoFechar} disabled={vender.isPending} larguraTotal>
          Cancelar
        </Botao>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Receber parcela

export function ModalReceber({ alvo, aoFechar }: { alvo: { parcela: ParcelaBrique; venda: Venda } | null; aoFechar: () => void }) {
  return (
    <Modal
      aberto={alvo !== null}
      aoFechar={aoFechar}
      titulo={alvo ? `Receber parcela ${alvo.parcela.numero}/${alvo.venda.quantidade_parcelas}` : 'Receber'}
      descricao={alvo ? alvo.venda.cliente_nome : undefined}
      largura="sm"
    >
      {alvo && <FormularioReceber key={alvo.parcela.id} parcela={alvo.parcela} venda={alvo.venda} aoFechar={aoFechar} />}
    </Modal>
  );
}

function FormularioReceber({ parcela, venda, aoFechar }: { parcela: ParcelaBrique; venda: Venda; aoFechar: () => void }) {
  const receber = useReceberParcela();
  const avisos = useAvisos();
  const emAberto = centavos(parcela.valor - parcela.pago);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [valor, setValor] = useState<Centavos | null>(emAberto);
  const [data, setData] = useState<string>(hoje());
  const [forma, setForma] = useState('PIX');
  const [erro, setErro] = useState<string | null>(null);
  const minimo = paraDataISO(venda.data_venda)!;
  const dataValida = ehDataISOValida(data) && data <= hoje() && data >= minimo;
  const valorValido = valor !== null && valor > 0 && valor <= emAberto;

  const enviar = async () => {
    setErro(null);
    try {
      const r = await receber.mutateAsync({ p_chave: chave, p_parcela_id: parcela.id, p_valor: valor!, p_forma: forma, p_data: data });
      setChave(crypto.randomUUID());
      avisos.sucesso(r.parcela_quitada ? 'Parcela quitada.' : 'Recebimento parcial registrado.');
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto-suave">
        Vence em {formatarDataBR(paraDataISO(parcela.vencimento)!)} · em aberto <strong className="text-texto">{formatarBRL(emAberto)}</strong>
      </p>
      <CampoMoeda rotulo="Valor recebido" obrigatorio valor={valor} aoMudar={setValor} erro={valor !== null && !valorValido ? `De R$ 0,01 a ${formatarBRL(emAberto)}.` : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Data" type="date" min={minimo} max={hoje()} value={data} onChange={(e) => setData(e.target.value)} erro={dataValida ? undefined : 'Data inválida.'} />
        <CampoSelecao rotulo="Forma" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value)} />
      </div>
      <Erro texto={erro} />
      <Rodape aoFechar={aoFechar} ocupado={receber.isPending}>
        <Botao onClick={enviar} carregando={receber.isPending} disabled={!valorValido || !dataValida}>
          Receber {valor && valorValido ? formatarBRL(valor) : ''}
        </Botao>
      </Rodape>
    </div>
  );
}

