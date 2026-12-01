import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, EsqueletoLista, EstadoErro } from '@/components/ui/Exibicao';
import { PainelClientes, PainelInadimplencia } from './AbasRelatorio';
import { PainelResultado } from './PainelResultado';
import { cn } from '@/lib/cn';
import { ehDataISOValida, hoje, type DataISO } from '@/lib/datas';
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
  periodoAnterior,
  periodoDoAtalho,
  porCliente,
  reaisCSV,
  resultadoDoPeriodo,
  textoPeriodo,
  type AtalhoPeriodo,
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
            valor === o.valor ? 'bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
          )}
        >
          {o.rotulo}
        </button>
      ))}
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
  const anterior = useMemo(
    () =>
      periodo && contratos.data && pagamentos.data && lancamentos.data && brique.data
        ? resultadoDoPeriodo(
            { contratos: contratos.data, pagamentos: pagamentos.data, lancamentos: lancamentos.data, vendas: brique.data.vendas },
            periodoAnterior(periodo, atalho),
          )
        : null,
    [periodo, atalho, contratos.data, pagamentos.data, lancamentos.data, brique.data],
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
          {resultado && anterior && periodo && <PainelResultado r={resultado} anterior={anterior} periodo={periodo} />}
        </div>
      ) : aba === 'CLIENTES' ? (
        <PainelClientes clientes={clientes} />
      ) : inad ? (
        <PainelInadimplencia inad={inad} />
      ) : null}
    </>
  );
}
