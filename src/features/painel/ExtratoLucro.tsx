import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Receipt } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Valor } from '@/components/ui/Exibicao';
import { Modal } from '@/components/ui/Modal';
import { formatarDataBR, mesDe, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mesVizinho } from '@/features/calendario/calendario';
import type { Pagamento } from '@/features/emprestimos/api';
import { nomeContrato, ROTULO_FORMA, type ResumoEmprestimo } from '@/features/emprestimos/rotulos';

const NOME_MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Lucro de cada pagamento: juros (contrato + rolagem) + multa + juros de atraso. */
export const lucroDoPagamento = (p: Pagamento) => p.juros_contrato_pago + p.juros_rolagem_pago + p.multa_paga + p.juros_atraso_pago;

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
  const [mes, setMes] = useState(mesInicial ?? mesDe(hoje));
  const porId = useMemo(() => new Map(contratos.map((c) => [c.id, c])), [contratos]);
  const linhas = useMemo(
    () =>
      pagamentos
        .filter((p) => !p.estornado_em && p.data_pagamento.startsWith(mes))
        .sort((a, b) => b.data_pagamento.localeCompare(a.data_pagamento) || b.recibo - a.recibo),
    [pagamentos, mes],
  );
  const total = linhas.reduce((s, p) => s + lucroDoPagamento(p), 0);
  const recebido = linhas.reduce((s, p) => s + p.valor, 0);
  const totalGeral = useMemo(() => pagamentos.filter((p) => !p.estornado_em).reduce((s, p) => s + lucroDoPagamento(p), 0), [pagamentos]);
  const nomeMes = NOME_MES.format(new Date(`${mes}-01T12:00:00Z`)).replace(/^./, (l) => l.toUpperCase());

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Extrato do lucro" descricao="Tudo que você recebeu, pagamento por pagamento, e quanto de cada um foi lucro (juros e multas)." largura="lg">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="borda-viva rounded-2xl border border-marca/30 bg-marca/5 p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-texto-suave">Lucro em {nomeMes.toLowerCase()}</p>
            <p className="texto-neon valor text-2xl font-black text-marca">
              <Valor centavos={centavos(total)} />
            </p>
            <p className="text-xs text-texto-suave">
              {linhas.length === 1 ? '1 pagamento' : `${linhas.length} pagamentos`} · recebido <Valor centavos={centavos(recebido)} />
            </p>
          </div>
          <div className="rounded-2xl border border-borda bg-superficie-2 p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-texto-suave">Lucro acumulado</p>
            <p className="valor text-2xl font-black">
              <Valor centavos={centavos(totalGeral)} />
            </p>
            <p className="text-xs text-texto-suave">Desde o primeiro pagamento</p>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Botao variante="fantasma" tamanho="sm" icone={<ChevronLeft className="size-4" />} onClick={() => setMes(mesVizinho(mes, -1))} aria-label="Mês anterior" />
          <p className="font-bold">{nomeMes}</p>
          <Botao variante="fantasma" tamanho="sm" icone={<ChevronRight className="size-4" />} onClick={() => setMes(mesVizinho(mes, 1))} aria-label="Próximo mês" disabled={mes >= mesDe(hoje)} />
        </div>

        {linhas.length === 0 ? (
          <p className="py-8 text-center text-sm text-texto-suave">Nenhum pagamento recebido neste mês.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-borda" aria-label="Pagamentos do mês">
            {linhas.map((p) => {
              const c = porId.get(p.emprestimo_id);
              const multas = p.multa_paga + p.juros_atraso_pago;
              const lucro = lucroDoPagamento(p);
              return (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-marca/30 bg-marca/10 text-marca" aria-hidden>
                    <Receipt className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {c ? (
                        <Link to={`/emprestimos/${c.id}`} onClick={aoFechar} className="hover:underline">
                          {c.cliente_nome}
                        </Link>
                      ) : (
                        'Contrato removido'
                      )}
                    </p>
                    <p className="truncate text-xs text-texto-suave">
                      {formatarDataBR(paraDataISO(p.data_pagamento)!)} · {c ? nomeContrato(c) : ''} · recibo nº {p.recibo} · {ROTULO_FORMA[p.forma] ?? p.forma}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={lucro > 0 ? 'valor font-black text-marca' : 'valor font-black text-texto-suave'} aria-label="Lucro do pagamento">
                      + <Valor centavos={centavos(lucro)} />
                    </p>
                    <p className="text-[11px] text-texto-suave">
                      de <Valor centavos={centavos(p.valor)} />
                      {multas > 0 && (
                        <>
                          {' '}
                          · multas <Valor centavos={centavos(multas)} />
                        </>
                      )}
                      {lucro === 0 && ' · só capital devolvido'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
