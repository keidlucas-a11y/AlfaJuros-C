import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, CalendarClock, Plus } from 'lucide-react';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, EstadoVazio, Etiqueta, Valor } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { buscarTodas } from '@/lib/consultas';
import { hoje } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { getSupabase } from '@/lib/supabase';
import { useNomeUsuario } from '@/features/auth/sessao';
import { useLancamentos } from '@/features/caixa/api';
import { useParcelasAbertas } from '@/features/cobrancas/api';
import { CHAVES_EMPRESTIMOS, useResumosEmprestimos, type Pagamento } from '@/features/emprestimos/api';
import { nomeContrato } from '@/features/emprestimos/rotulos';
import { GraficoRecebido } from './GraficoRecebido';
import { calcularIndicadores } from './indicadores';

function usePagamentos() {
  return useQuery({
    queryKey: [...CHAVES_EMPRESTIMOS.todos, 'pagamentos-todos'] as const,
    queryFn: () => buscarTodas<Pagamento>(() => getSupabase().from('pagamentos').select('*').order('data_pagamento').order('id')),
  });
}

function Numero({ rotulo, valor, detalhe, tom, para, rotuloAria }: { rotulo: string; valor: number; detalhe?: ReactNode; tom?: 'perigo' | 'sucesso'; para?: string; rotuloAria?: string }) {
  const conteudo = (
    <Cartao className={cn('h-full', tom === 'perigo' && valor > 0 && 'border-perigo/40', para && 'transition-colors hover:border-marca')}>
      <p className="text-sm text-texto-suave">{rotulo}</p>
      <p
        className={cn('mt-1 text-2xl font-extrabold', tom === 'perigo' && valor > 0 && 'text-perigo', tom === 'sucesso' && valor > 0 && 'text-sucesso')}
        aria-label={rotuloAria ?? rotulo}
      >
        {valor < 0 && '− '}
        <Valor centavos={centavos(Math.abs(valor))} />
      </p>
      {detalhe && <p className="text-xs text-texto-suave">{detalhe}</p>}
    </Cartao>
  );
  return para ? (
    <Link to={para} className="block">
      {conteudo}
    </Link>
  ) : (
    conteudo
  );
}

const plural = (n: number, um: string, varios: string) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);

export function PaginaPainel() {
  const nomeCompleto = useNomeUsuario();
  const contratos = useResumosEmprestimos();
  const parcelas = useParcelasAbertas();
  const pagamentos = usePagamentos();
  const lancamentos = useLancamentos();
  const dataHoje = hoje();

  const consultas = [contratos, parcelas, pagamentos, lancamentos];
  const erro = consultas.find((c) => c.isError)?.error;
  const pronto = contratos.data && parcelas.data && pagamentos.data && lancamentos.data;

  const ind = useMemo(
    () =>
      pronto
        ? calcularIndicadores({ contratos: contratos.data!, parcelas: parcelas.data!, pagamentos: pagamentos.data!, lancamentos: lancamentos.data!, hoje: dataHoje })
        : null,
    [pronto, contratos.data, parcelas.data, pagamentos.data, lancamentos.data, dataHoje],
  );

  const nome = nomeCompleto.split(' ')[0];
  const hora = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';

  if (erro) return <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => consultas.forEach((c) => void c.refetch())} />;

  return (
    <>
      <CabecalhoPagina
        titulo={nome ? `${saudacao}, ${nome}` : saudacao}
        descricao="Como está a operação hoje."
        acoes={
          <Link
            to="/emprestimos/novo"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-marca px-4 text-sm font-semibold text-sobre-marca shadow-sm hover:bg-marca-forte"
          >
            <Plus className="size-4" aria-hidden /> Novo empréstimo
          </Link>
        }
      />

      {!ind ? (
        <div className="flex flex-col gap-4" role="status" aria-label="Carregando">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Esqueleto key={i} className="h-28" />
            ))}
          </div>
          <Esqueleto className="h-72" />
        </div>
      ) : ind.contratosAtivos === 0 && ind.serie.every((m) => m.lucro + m.principal === 0) && ind.saldoCaixa === 0 ? (
        <EstadoVazio
          titulo="Tudo pronto para começar"
          descricao="Lance seu dinheiro inicial no Caixa (aporte) e crie o primeiro empréstimo. O painel se preenche sozinho."
          acao={
            <div className="flex gap-4">
              <Link to="/caixa" className="text-sm font-semibold text-marca hover:underline">
                Lançar aporte
              </Link>
              <Link to="/emprestimos/novo" className="text-sm font-semibold text-marca hover:underline">
                Novo empréstimo
              </Link>
            </div>
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Numero rotulo="Saldo em caixa" valor={ind.saldoCaixa} para="/caixa" detalhe={ind.saldoCaixa < 0 ? 'Negativo: lance seus aportes no Caixa' : 'Disponível para emprestar'} />
            <Numero rotulo="Capital na rua" valor={ind.capitalNaRua} para="/emprestimos" detalhe={plural(ind.contratosAtivos, 'contrato ativo', 'contratos ativos')} />
            <Numero rotulo="A receber" valor={ind.aReceber} detalhe={ind.encargosEmAtraso > 0 ? <>inclui <Valor centavos={centavos(ind.encargosEmAtraso)} /> de multa e juros</> : 'Saldo de todos os contratos ativos'} />
            <Numero
              rotulo="Em atraso"
              valor={ind.emAtraso.valor}
              tom="perigo"
              para="/cobrancas"
              detalhe={ind.emAtraso.contratos > 0 ? `${plural(ind.emAtraso.contratos, 'contrato', 'contratos')} de ${plural(ind.emAtraso.clientes, 'cliente', 'clientes')}` : 'Ninguém atrasado'}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <Cartao className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="font-bold">Recebido por mês</h2>
                  <p className="text-xs text-texto-suave">Pagamentos de parcelas nos últimos 6 meses (estornos não contam)</p>
                </div>
                <dl className="flex gap-6 text-right">
                  <div>
                    <dt className="text-xs text-texto-suave">Lucro este mês</dt>
                    <dd className="text-lg font-extrabold" aria-label="Lucro este mês">
                      <Valor centavos={centavos(ind.mes.lucro)} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-texto-suave">Recebido este mês</dt>
                    <dd className="text-lg font-extrabold">
                      <Valor centavos={centavos(ind.mes.recebido)} />
                    </dd>
                  </div>
                </dl>
              </div>
              <GraficoRecebido serie={ind.serie} />
              <p className="text-xs text-texto-suave">
                Emprestado este mês: <Valor centavos={centavos(ind.mes.emprestado)} /> em {plural(ind.mes.novosContratos, 'contrato novo', 'contratos novos')}.
                {ind.emAnalise > 0 && (
                  <>
                    {' '}
                    <Link to="/emprestimos" className="font-semibold text-marca hover:underline">
                      {plural(ind.emAnalise, 'proposta', 'propostas')} em análise
                    </Link>
                    .
                  </>
                )}
              </p>
            </Cartao>

            <div className="flex flex-col gap-5">
              <Cartao className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-bold">
                    <CalendarClock className="size-4 text-alerta" aria-hidden /> Vence hoje
                  </h2>
                  <span className="text-sm font-semibold">
                    <Valor centavos={centavos(ind.venceHoje.valor)} />
                  </span>
                </div>
                {ind.venceHoje.itens.length === 0 ? (
                  <p className="text-sm text-texto-suave">Nenhuma parcela vence hoje.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-borda text-sm" aria-label="Vencem hoje">
                    {ind.venceHoje.itens.slice(0, 5).map(({ parcela, contrato }) => (
                      <li key={parcela.id} className="flex items-center justify-between gap-2 py-1.5">
                        <Link to={`/emprestimos/${contrato.id}`} className="min-w-0 truncate hover:underline">
                          {contrato.cliente_nome}
                        </Link>
                        <Valor centavos={centavos(parcela.total_devido)} />
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-texto-suave">
                  Próximos 7 dias: <Valor centavos={centavos(ind.proximos7Dias.valor)} /> em {plural(ind.proximos7Dias.quantidade, 'parcela', 'parcelas')}
                </p>
              </Cartao>

              <Cartao className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="size-4 text-perigo" aria-hidden /> Maiores atrasos
                </h2>
                {ind.piores.length === 0 ? (
                  <p className="text-sm text-texto-suave">Nenhum contrato atrasado.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-borda text-sm" aria-label="Maiores atrasos">
                    {ind.piores.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 py-1.5">
                        <Link to={`/emprestimos/${c.id}`} className="min-w-0 hover:underline">
                          <span className="block truncate">{c.cliente_nome}</span>
                          <span className="text-xs text-texto-suave">{nomeContrato(c)}</span>
                        </Link>
                        <div className="text-right">
                          <Valor centavos={centavos(c.total_devido)} forte />
                          <div>
                            <Etiqueta tom="perigo">{c.dias_atraso} dias</Etiqueta>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {ind.emAtraso.contratos > 0 && (
                  <Link to="/cobrancas" className="inline-flex items-center gap-1 text-sm font-semibold text-marca hover:underline">
                    Ir para cobranças <ArrowRight className="size-4" aria-hidden />
                  </Link>
                )}
              </Cartao>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
