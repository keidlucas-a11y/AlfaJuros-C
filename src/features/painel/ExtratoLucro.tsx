import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Receipt, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Valor } from '@/components/ui/Exibicao';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { formatarDataBR, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { mesVizinho } from '@/features/calendario/calendario';
import type { Pagamento } from '@/features/emprestimos/api';
import { nomeContrato, ROTULO_FORMA, type ResumoEmprestimo } from '@/features/emprestimos/rotulos';
import { lucroDoPagamento } from './indicadores';
import { agruparPorDia, mediaMensal, pagamentosValidos, rankingClientes, resumoDoMes, serieLucro, variacao } from './calculosExtrato';

const NOME_MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const MES_CURTO = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const DIA_SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' });

const nomeDoMes = (mes: string) => NOME_MES.format(new Date(`${mes}-01T12:00:00Z`)).replace(/^./, (l) => l.toUpperCase());
const mesCurto = (mes: string) => MES_CURTO.format(new Date(`${mes}-01T12:00:00Z`)).replace('.', '');
const diaSemana = (dia: string) => DIA_SEMANA.format(new Date(`${dia}T12:00:00Z`)).replace(/^./, (l) => l.toUpperCase());
const pct = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);

const ROTULO_MODO: Record<string, string> = { JUROS: 'Só juros', PARCIAL: 'Parcial' };

const FONTES = [
  { chave: 'juros', rotulo: 'Juros dos contratos', cor: 'bg-marca' },
  { chave: 'rolagem', rotulo: 'Só juros (adiou a parcela)', cor: 'bg-teal-400' },
  { chave: 'multas', rotulo: 'Multas e juros de atraso', cor: 'bg-amber-400' },
] as const;

function Rotulo({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-extrabold uppercase tracking-wider text-texto-suave">{children}</p>;
}

/** Extrato do lucro realizado, mês a mês: TODOS os pagamentos recebidos, cada um com o quanto dele foi lucro
 * (um pagamento só de capital, como o de um contrato sem juros, aparece com lucro R$ 0,00). */
export function ExtratoLucro({
  aberto,
  aoFechar,
  pagamentos,
  contratos,
  hoje,
  mesInicial,
}: {
  aberto: boolean;
  aoFechar: () => void;
  pagamentos: Pagamento[];
  contratos: ResumoEmprestimo[];
  hoje: DataISO;
  /** Abre neste mês (AAAA-MM), o mesmo escolhido em "Lucro por mês". */
  mesInicial?: string;
}) {
  const mesHoje = mesDe(hoje);
  const [mes, setMes] = useState(mesInicial ?? mesHoje);
  const porId = useMemo(() => new Map(contratos.map((c) => [c.id, c])), [contratos]);
  const validos = useMemo(() => pagamentosValidos(pagamentos), [pagamentos]);
  const linhas = useMemo(() => validos.filter((p) => p.data_pagamento.startsWith(mes)), [validos, mes]);

  const resumo = useMemo(() => resumoDoMes(validos, mes), [validos, mes]);
  const anterior = useMemo(() => resumoDoMes(validos, mesVizinho(mes, -1)), [validos, mes]);
  // Janela fixa nos últimos 6 meses; se o mês escolhido for mais antigo, a janela vai até ele.
  const fimSerie = mes > mesVizinho(mesHoje, -6) ? mesHoje : mesVizinho(mes, 3);
  const serie = useMemo(() => serieLucro(validos, fimSerie, 6), [validos, fimSerie]);
  const acumulado = useMemo(() => validos.reduce((s, p) => s + lucroDoPagamento(p), 0), [validos]);
  const media = useMemo(() => mediaMensal(validos, mesHoje), [validos, mesHoje]);
  const ranking = useMemo(
    () =>
      rankingClientes(linhas, (id) => {
        const c = porId.get(id);
        return c ? { id: c.cliente_id, nome: c.cliente_nome } : undefined;
      }),
    [linhas, porId],
  );
  const dias = useMemo(() => agruparPorDia(linhas), [linhas]);

  const nomeMes = nomeDoMes(mes);
  const delta = variacao(resumo.lucro, anterior.lucro);
  const maiorBarra = Math.max(...serie.map((s) => s.lucro), 1);
  const margem = pct(resumo.lucro, resumo.recebido);

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Extrato do lucro" descricao="Tudo que você recebeu, pagamento por pagamento, e quanto de cada um foi lucro (juros e multas)." largura="lg">
      <div className="flex flex-col gap-5">
        {/* Mês */}
        <div className="flex items-center justify-between rounded-2xl border border-borda bg-superficie-2 px-1 py-1">
          <Botao variante="fantasma" tamanho="sm" icone={<ChevronLeft className="size-4" />} onClick={() => setMes(mesVizinho(mes, -1))} aria-label="Mês anterior" />
          <p className="font-bold">{nomeMes}</p>
          <Botao variante="fantasma" tamanho="sm" icone={<ChevronRight className="size-4" />} onClick={() => setMes(mesVizinho(mes, 1))} aria-label="Próximo mês" disabled={mes >= mesHoje} />
        </div>

        {/* Números do mês */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="borda-viva rounded-2xl border border-marca/30 bg-marca/5 p-3.5 sm:col-span-1" aria-label="Lucro do mês">
            <Rotulo>Lucro do mês</Rotulo>
            <p className="texto-neon valor text-2xl font-black text-marca">
              <Valor centavos={centavos(resumo.lucro)} />
            </p>
            {delta === null ? (
              <p className="text-xs text-texto-suave">{anterior.lucro === 0 && resumo.lucro > 0 ? 'Sem lucro no mês anterior' : 'Sem comparação com o mês anterior'}</p>
            ) : (
              <p
                className={cn('flex items-center gap-1 text-xs font-bold', delta >= 0 ? 'text-sucesso' : 'text-perigo')}
                title={`${nomeDoMes(mesVizinho(mes, -1))}: ${formatarBRL(centavos(anterior.lucro))}`}
              >
                {delta >= 0 ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
                {delta >= 0 ? '+' : ''}
                {delta}% vs. {mesCurto(mesVizinho(mes, -1))}
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-borda bg-superficie-2 p-3.5" aria-label="Recebido no mês">
            <Rotulo>Recebido no mês</Rotulo>
            <p className="valor text-2xl font-black">
              <Valor centavos={centavos(resumo.recebido)} />
            </p>
            <p className="text-xs text-texto-suave">
              {resumo.qtd === 1 ? '1 pagamento' : `${resumo.qtd} pagamentos`}
              {resumo.recebido > 0 && ` · ${margem}% foi lucro`}
            </p>
          </div>
          <div className="rounded-2xl border border-borda bg-superficie-2 p-3.5" aria-label="Lucro acumulado">
            <Rotulo>Lucro acumulado</Rotulo>
            <p className="valor text-2xl font-black">
              <Valor centavos={centavos(acumulado)} />
            </p>
            <p className="text-xs text-texto-suave">
              Média de <Valor centavos={centavos(media)} /> por mês
            </p>
          </div>
        </div>

        {/* Últimos 6 meses */}
        <section aria-label="Lucro nos últimos meses" className="rounded-2xl border border-borda p-3.5">
          <Rotulo>Lucro nos últimos meses</Rotulo>
          <ol className="mt-3 grid grid-cols-6 items-end gap-2">
            {serie.map((s) => {
              const ativo = s.mes === mes;
              const futuro = s.mes > mesHoje;
              return (
                <li key={s.mes} className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    disabled={futuro}
                    onClick={() => setMes(s.mes)}
                    aria-pressed={ativo}
                    aria-label={`${nomeDoMes(s.mes)}: ${formatarBRL(centavos(s.lucro))}`}
                    className="group flex h-24 w-full flex-col items-center justify-end gap-1 disabled:opacity-40"
                  >
                    <span className={cn('valor text-[10px] font-bold', ativo ? 'text-marca' : 'text-texto-suave')}>
                      {s.lucro > 0 ? formatarBRL(centavos(s.lucro)).replace('R$', '').replace(/,\d\d$/, '').trim() : '–'}
                    </span>
                    <span
                      className={cn(
                        'w-full max-w-10 rounded-lg transition-colors',
                        ativo ? 'bg-marca shadow-[0_0_16px_-2px_rgb(var(--neon)/0.8)]' : 'bg-marca/25 group-hover:bg-marca/45',
                      )}
                      style={{ height: `${Math.max(4, Math.round((s.lucro / maiorBarra) * 64))}px` }}
                    />
                  </button>
                  <span className={cn('text-[11px] font-bold capitalize', ativo ? 'text-texto' : 'text-texto-suave')}>{mesCurto(s.mes)}</span>
                </li>
              );
            })}
          </ol>
        </section>

        {resumo.qtd > 0 && (
          <div className="flex flex-col gap-3">
            {/* De onde veio o lucro */}
            <section aria-label="De onde veio o lucro" className="flex flex-col gap-3 rounded-2xl border border-borda p-3.5">
              <Rotulo>De onde veio o dinheiro</Rotulo>
              {resumo.lucro > 0 && (
                <div className="flex h-2.5 overflow-hidden rounded-full bg-superficie-2" aria-hidden>
                  {FONTES.map((f) => (
                    <span key={f.chave} className={f.cor} style={{ width: `${pct(resumo[f.chave], resumo.lucro)}%` }} />
                  ))}
                </div>
              )}
              <ul className="flex flex-col gap-1.5 text-sm">
                {FONTES.filter((f) => resumo[f.chave] > 0).map((f) => (
                  <li key={f.chave} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <span className={cn('size-2.5 rounded-full', f.cor)} aria-hidden />
                      {f.rotulo}
                    </span>
                    <span className="flex shrink-0 items-baseline gap-2 whitespace-nowrap">
                      <Valor centavos={centavos(resumo[f.chave])} forte />
                      <span className="w-9 text-right text-xs text-texto-suave">{pct(resumo[f.chave], resumo.lucro)}%</span>
                    </span>
                  </li>
                ))}
                <li className="flex items-center justify-between gap-2 border-t border-borda pt-1.5 text-texto-suave">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full border border-texto-suave/60" aria-hidden />
                    Capital devolvido (não é lucro)
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2 whitespace-nowrap">
                    <Valor centavos={centavos(resumo.capital)} />
                    <span className="w-9" />
                  </span>
                </li>
                {resumo.descontos > 0 && (
                  <li className="flex items-center justify-between gap-2 text-texto-suave">
                    <span className="pl-[18px]">Descontos e isenções que você deu</span>
                    <span className="flex shrink-0 items-baseline gap-2 whitespace-nowrap text-alerta">
                      <span>
                        − <Valor centavos={centavos(resumo.descontos)} />
                      </span>
                      <span className="w-9" />
                    </span>
                  </li>
                )}
              </ul>
            </section>

            {/* Quem mais deu lucro */}
            <section aria-label="Quem mais deu lucro" className="flex flex-col gap-3 rounded-2xl border border-borda p-3.5">
              <Rotulo>Quem mais deu lucro</Rotulo>
              {ranking.length === 0 ? (
                <p className="text-sm text-texto-suave">Nenhum pagamento com lucro neste mês.</p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {ranking.map((c, i) => (
                    <li key={c.chave} className="flex items-center gap-2.5 text-sm">
                      <span
                        className={cn(
                          'flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-black',
                          i === 0 ? 'bg-amber-400/15 text-amber-400' : 'bg-superficie-2 text-texto-suave',
                        )}
                        aria-hidden
                      >
                        {i === 0 ? <Trophy className="size-3.5" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.nome}</span>
                        <span className="text-xs text-texto-suave">
                          {c.qtd === 1 ? '1 pagamento' : `${c.qtd} pagamentos`} · {pct(c.lucro, resumo.lucro)}% do lucro
                        </span>
                      </span>
                      <span className="valor font-bold text-marca">
                        <Valor centavos={centavos(c.lucro)} />
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}

        {/* Pagamentos, dia a dia */}
        {linhas.length === 0 ? (
          <p className="py-8 text-center text-sm text-texto-suave">Nenhum pagamento recebido neste mês.</p>
        ) : (
          <section className="flex flex-col gap-3">
            <Rotulo>Pagamentos do mês</Rotulo>
            <ul className="flex flex-col gap-4" aria-label="Pagamentos do mês">
              {dias.map((d) => (
                <li key={d.dia} className="flex flex-col gap-1" aria-label={formatarDataBR(paraDataISO(d.dia)!)}>
                  <div className="flex items-baseline justify-between gap-2 border-b border-borda pb-1.5 text-xs">
                    <span className="font-bold">
                      {diaSemana(d.dia)}, {formatarDataBR(paraDataISO(d.dia)!).slice(0, 5)}
                    </span>
                    <span className="text-texto-suave">
                      lucro do dia <Valor centavos={centavos(d.lucro)} className="font-bold text-texto" />
                    </span>
                  </div>
                  <ul className="flex flex-col divide-y divide-borda">
                    {d.itens.map((p) => (
                      <LinhaPagamento key={p.id} p={p} c={porId.get(p.emprestimo_id)} aoFechar={aoFechar} />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}

function LinhaPagamento({ p, c, aoFechar }: { p: Pagamento; c: ResumoEmprestimo | undefined; aoFechar: () => void }) {
  const lucro = lucroDoPagamento(p);
  const multas = p.multa_paga + p.juros_atraso_pago;
  const partes = [
    { rotulo: 'juros', valor: p.juros_contrato_pago + p.juros_rolagem_pago },
    { rotulo: 'multas', valor: multas },
    { rotulo: 'capital', valor: p.principal_pago },
  ].filter((x) => x.valor > 0);
  const modo = ROTULO_MODO[p.modo];
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-marca/30 bg-marca/10 text-marca" aria-hidden>
        <Receipt className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-sm font-semibold">
          {c ? (
            <Link to={`/emprestimos/${c.id}`} onClick={aoFechar} className="truncate hover:underline">
              {c.cliente_nome}
            </Link>
          ) : (
            'Contrato removido'
          )}
          {modo && <span className="shrink-0 rounded-md border border-teal-400/40 bg-teal-400/10 px-1.5 py-px text-[10px] font-extrabold text-teal-400">{modo}</span>}
          {p.dias_atraso > 0 && (
            <span className="shrink-0 rounded-md border border-amber-400/40 bg-amber-400/10 px-1.5 py-px text-[10px] font-extrabold text-amber-400">
              {p.dias_atraso === 1 ? '1 dia de atraso' : `${p.dias_atraso} dias de atraso`}
            </span>
          )}
        </p>
        <p className="truncate text-xs text-texto-suave">
          {c ? nomeContrato(c) : ''} · recibo nº {p.recibo} · {ROTULO_FORMA[p.forma] ?? p.forma}
        </p>
        {partes.length > 1 && (
          <p className="truncate text-[11px] text-texto-suave">
            {partes.map((x, i) => (
              <span key={x.rotulo}>
                {i > 0 && ' · '}
                {x.rotulo} <Valor centavos={centavos(x.valor)} />
              </span>
            ))}
          </p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className={lucro > 0 ? 'valor font-black text-marca' : 'valor font-black text-texto-suave'} aria-label="Lucro do pagamento">
          + <Valor centavos={centavos(lucro)} />
        </p>
        <p className="text-[11px] text-texto-suave">
          de <Valor centavos={centavos(p.valor)} />
          {lucro === 0 && ' · só capital devolvido'}
        </p>
      </div>
    </li>
  );
}
