import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, Valor } from '@/components/ui/Exibicao';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
import { cn } from '@/lib/cn';
import { ehDataISOValida, hoje, type DataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { useBrique } from '@/features/brique/api';
import { useLancamentos } from '@/features/caixa/api';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { usePagamentosTodos, useResumosEmprestimos } from '@/features/emprestimos/api';
import {
  ATALHOS,
  baixarCSV,
  gerarCSV,
  inadimplencia,
  periodoDoAtalho,
  porCliente,
  reaisCSV,
  resultadoDoPeriodo,
  textoPeriodo,
  type AtalhoPeriodo,
  type LinhaCliente,
  type Periodo,
} from './relatorios';

type Aba = 'RESULTADO' | 'CLIENTES' | 'INADIMPLENCIA';

function Grupo<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={cn(
            'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            valor === o.valor ? 'bg-superficie text-texto shadow-sm' : 'text-texto-suave hover:text-texto',
          )}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

function Linha({ rotulo, valor, sinal, forte, detalhe }: { rotulo: string; valor: number; sinal?: '+' | '−'; forte?: boolean; detalhe?: ReactNode }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-2', forte && 'border-t border-borda pt-3 text-base font-bold')}>
      <dt className={forte ? undefined : 'text-texto-suave'}>
        {rotulo}
        {detalhe && <span className="block text-xs font-normal text-texto-suave">{detalhe}</span>}
      </dt>
      <dd className={cn('valor', forte && valor < 0 && 'text-perigo')} aria-label={rotulo}>
        {sinal && valor !== 0 && `${sinal} `}
        {!sinal && valor < 0 && '− '}
        <Valor centavos={centavos(Math.abs(valor))} />
      </dd>
    </div>
  );
}

export function PaginaRelatorios() {
  const contratos = useResumosEmprestimos();
  const pagamentos = usePagamentosTodos();
  const lancamentos = useLancamentos();
  const brique = useBrique();
  const parcelas = useParcelasAbertas();
  const dataHoje = hoje();

  const [aba, setAba] = useState<Aba>('RESULTADO');
  const [atalho, setAtalho] = useState<AtalhoPeriodo>('ESTE_MES');
  const [de, setDe] = useState<string>(periodoDoAtalho('ESTE_MES', dataHoje).de);
  const [ate, setAte] = useState<string>(dataHoje);

  const personalizadoValido = ehDataISOValida(de) && ehDataISOValida(ate) && de <= ate;
  const periodo = useMemo<Periodo | null>(
    () => (atalho === 'PERSONALIZADO' ? (personalizadoValido ? { de: de as DataISO, ate: ate as DataISO } : null) : periodoDoAtalho(atalho, dataHoje)),
    [atalho, personalizadoValido, de, ate, dataHoje],
  );

  const consultas = [contratos, pagamentos, lancamentos, brique, parcelas];
  const erro = consultas.find((c) => c.isError)?.error;
  const carregando = consultas.some((c) => c.isPending);

  const resultado = useMemo(
    () =>
      periodo && contratos.data && pagamentos.data && lancamentos.data && brique.data
        ? resultadoDoPeriodo({ contratos: contratos.data, pagamentos: pagamentos.data, lancamentos: lancamentos.data, vendas: brique.data.vendas }, periodo)
        : null,
    [periodo, contratos.data, pagamentos.data, lancamentos.data, brique.data],
  );
  const clientes = useMemo(() => (contratos.data && pagamentos.data ? porCliente(contratos.data, pagamentos.data) : []), [contratos.data, pagamentos.data]);
  const inad = useMemo(() => (parcelas.data && contratos.data ? inadimplencia(parcelas.data, contratos.data, dataHoje) : null), [parcelas.data, contratos.data, dataHoje]);

  const exportar = () => {
    if (aba === 'RESULTADO' && resultado && periodo) {
      const r = resultado;
      baixarCSV(
        `resultado_${periodo.de}_a_${periodo.ate}.csv`,
        gerarCSV([
          ['Resultado', textoPeriodo(periodo)],
          ['Item', 'Valor (R$)'],
          ['Juros recebidos', reaisCSV(r.recebido.juros)],
          ['Multas e juros de atraso recebidos', reaisCSV(r.recebido.multas)],
          ['Lucro do brique', reaisCSV(r.lucroBrique)],
          ['Despesas', reaisCSV(-r.despesas)],
          ['Perdas (capital não devolvido)', reaisCSV(-r.perdas.valor)],
          ['Lucro líquido', reaisCSV(r.lucroLiquido)],
          [],
          ['Capital devolvido', reaisCSV(r.recebido.principal)],
          ['Total recebido em parcelas', reaisCSV(r.recebido.total)],
          ['Entradas de acordo', reaisCSV(r.entradasAcordo)],
          ['Dinheiro novo emprestado', reaisCSV(r.emprestado.valor)],
        ]),
      );
    } else if (aba === 'CLIENTES') {
      baixarCSV(
        `clientes_${dataHoje}.csv`,
        gerarCSV([
          ['Cliente', 'Contratos', 'Emprestado (R$)', 'Recebido (R$)', 'Lucro (R$)', 'Em aberto (R$)', 'Maior atraso (dias)'],
          ...clientes.map((c) => [c.nome, c.contratos, reaisCSV(c.emprestado), reaisCSV(c.recebido), reaisCSV(c.lucro), reaisCSV(c.emAberto), c.maiorAtraso]),
        ]),
      );
    } else if (aba === 'INADIMPLENCIA' && inad) {
      baixarCSV(
        `inadimplencia_${dataHoje}.csv`,
        gerarCSV([
          ['Faixa de atraso', 'Parcelas', 'Saldo sem encargos (R$)', 'Devido hoje (R$)'],
          ...inad.faixas.map((f) => [f.rotulo, f.parcelas, reaisCSV(f.saldo), reaisCSV(f.total)]),
          ['Total', inad.faixas.reduce((s, f) => s + f.parcelas, 0), reaisCSV(inad.faixas.reduce((s, f) => s + f.saldo, 0)), reaisCSV(inad.atrasado)],
        ]),
      );
    }
  };

  const colunasClientes: Coluna<LinhaCliente>[] = [
    {
      chave: 'nome',
      titulo: 'Cliente',
      principal: true,
      render: (c) => (
        <Link to={`/clientes/${c.clienteId}`} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>
          {c.nome}
        </Link>
      ),
    },
    { chave: 'contratos', titulo: 'Contratos', alinhamento: 'centro', ocultarNoCelular: true, render: (c) => <span className="valor">{c.contratos}</span> },
    { chave: 'emprestado', titulo: 'Emprestado', alinhamento: 'direita', ocultarNoCelular: true, render: (c) => <Valor centavos={centavos(c.emprestado)} /> },
    { chave: 'recebido', titulo: 'Recebido', alinhamento: 'direita', ocultarNoCelular: true, render: (c) => <Valor centavos={centavos(c.recebido)} /> },
    { chave: 'lucro', titulo: 'Lucro', alinhamento: 'direita', render: (c) => <Valor centavos={centavos(c.lucro)} /> },
    {
      chave: 'aberto',
      titulo: 'Em aberto',
      alinhamento: 'direita',
      render: (c) => (
        <span className={cn(c.maiorAtraso > 0 && 'text-perigo')}>
          <Valor centavos={centavos(c.emAberto)} forte />
          {c.maiorAtraso > 0 && <span className="block text-xs">{c.maiorAtraso} dias de atraso</span>}
        </span>
      ),
    },
  ];

  const maiorFaixa = Math.max(1, ...(inad?.faixas.map((f) => f.total) ?? [0]));

  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios"
        descricao="Resultado do negócio, clientes e inadimplência."
        acoes={
          <Botao variante="secundario" icone={<Download className="size-4" />} onClick={exportar} disabled={carregando || (aba === 'RESULTADO' && !resultado)}>
            Exportar planilha
          </Botao>
        }
      />
      <div className="mb-5">
        <Grupo
          rotulo="Relatório"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: 'RESULTADO', rotulo: 'Resultado' },
            { valor: 'CLIENTES', rotulo: 'Por cliente' },
            { valor: 'INADIMPLENCIA', rotulo: 'Inadimplência' },
          ]}
        />
      </div>

      {erro ? (
        <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => consultas.forEach((c) => void c.refetch())} />
      ) : carregando ? (
        <EsqueletoLista />
      ) : aba === 'RESULTADO' ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <Grupo rotulo="Período" valor={atalho} aoMudar={setAtalho} opcoes={ATALHOS} />
            {atalho === 'PERSONALIZADO' && (
              <div className="flex gap-3">
                <CampoTexto rotulo="De" type="date" max={dataHoje} value={de} onChange={(e) => setDe(e.target.value)} />
                <CampoTexto rotulo="Até" type="date" max={dataHoje} value={ate} onChange={(e) => setAte(e.target.value)} erro={personalizadoValido ? undefined : 'Período inválido.'} />
              </div>
            )}
          </div>
          {resultado && periodo && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Cartao>
                <h2 className="font-bold">Lucro do período</h2>
                <p className="mb-2 text-xs text-texto-suave">{textoPeriodo(periodo)}</p>
                <dl className="text-sm">
                  <Linha rotulo="Juros recebidos" valor={resultado.recebido.juros} sinal="+" detalhe={`${resultado.recebido.pagamentos} pagamentos`} />
                  <Linha rotulo="Multas e juros de atraso" valor={resultado.recebido.multas} sinal="+" />
                  <Linha rotulo="Lucro do brique" valor={resultado.lucroBrique} sinal={resultado.lucroBrique >= 0 ? '+' : '−'} />
                  <Linha rotulo="Despesas" valor={resultado.despesas} sinal="−" detalhe="Lançadas no Caixa" />
                  <Linha
                    rotulo="Perdas"
                    valor={resultado.perdas.valor}
                    sinal="−"
                    detalhe={resultado.perdas.contratos > 0 ? `Capital não devolvido de ${resultado.perdas.contratos} contrato(s) baixado(s)` : 'Nenhum contrato baixado como perda'}
                  />
                  <Linha rotulo="Lucro líquido" valor={resultado.lucroLiquido} forte />
                </dl>
              </Cartao>
              <Cartao>
                <h2 className="font-bold">Movimento de dinheiro</h2>
                <p className="mb-2 text-xs text-texto-suave">Não é lucro: mostra o que entrou e saiu.</p>
                <dl className="text-sm">
                  <Linha rotulo="Capital devolvido pelos clientes" valor={resultado.recebido.principal} />
                  <Linha rotulo="Total recebido em parcelas" valor={resultado.recebido.total} />
                  <Linha rotulo="Entradas de acordo" valor={resultado.entradasAcordo} />
                  <Linha rotulo="Dinheiro novo emprestado" valor={resultado.emprestado.valor} detalhe={`${resultado.emprestado.contratos} contrato(s)`} />
                </dl>
              </Cartao>
            </div>
          )}
        </div>
      ) : aba === 'CLIENTES' ? (
        clientes.length === 0 ? (
          <EstadoVazio titulo="Nenhum cliente com contrato" descricao="Os clientes aparecem aqui depois do primeiro empréstimo." />
        ) : (
          <>
            <p className="mb-3 text-xs text-texto-suave">Desde o início. Ordenado por quem deve mais hoje.</p>
            <Tabela rotulo="Clientes" colunas={colunasClientes} linhas={clientes} chaveLinha={(c) => c.clienteId} />
          </>
        )
      ) : inad ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <Cartao>
            <h2 className="mb-3 font-bold">Parcelas atrasadas por faixa</h2>
            <table className="w-full text-sm" aria-label="Inadimplência por faixa">
              <thead>
                <tr className="text-left text-xs text-texto-suave">
                  <th className="py-1 font-medium">Atraso</th>
                  <th className="py-1 text-center font-medium">Parcelas</th>
                  <th className="hidden py-1 text-right font-medium sm:table-cell">Saldo</th>
                  <th className="py-1 text-right font-medium">Devido hoje</th>
                </tr>
              </thead>
              <tbody>
                {inad.faixas.map((f) => (
                  <tr key={f.rotulo} className="border-t border-borda">
                    <td className="py-2">
                      {f.rotulo}
                      <span className="mt-1 block h-1.5 rounded-full bg-superficie-2" aria-hidden>
                        <span className="block h-full rounded-full" style={{ width: `${(f.total / maiorFaixa) * 100}%`, background: 'var(--grafico-2)' }} />
                      </span>
                    </td>
                    <td className="valor py-2 text-center">{f.parcelas}</td>
                    <td className="hidden py-2 text-right sm:table-cell">
                      <Valor centavos={centavos(f.saldo)} />
                    </td>
                    <td className="py-2 text-right font-semibold">
                      <Valor centavos={centavos(f.total)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
          <Cartao className="flex flex-col gap-2">
            <p className="text-sm text-texto-suave">Taxa de inadimplência</p>
            <p className={cn('text-3xl font-extrabold', inad.taxa > 0 && 'text-perigo')} aria-label="Taxa de inadimplência">
              {inad.taxa.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
            </p>
            <p className="text-xs text-texto-suave">
              <Valor centavos={centavos(inad.atrasado)} /> atrasados de <Valor centavos={centavos(inad.aReceber)} /> a receber.
            </p>
            {inad.atrasado > 0 && (
              <Link to="/cobrancas" className="mt-2 text-sm font-semibold text-marca hover:underline">
                Ir para cobranças
              </Link>
            )}
          </Cartao>
        </div>
      ) : null}
    </>
  );
}
