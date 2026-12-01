import { MessageCircle, Printer } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Modal } from '@/components/ui/Modal';
import { formatarDataBR, formatarDataHoraBR, paraDataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { mascaraCPF, telefoneParaWhatsApp } from '@/lib/formatacao';
import { useConfiguracoes } from '@/features/configuracoes/api';
import type { Emprestimo, Pagamento } from './api';
import { nomeContrato, ROTULO_FORMA, type ResumoEmprestimo } from './rotulos';

const ROTULO_MODO: Record<string, string> = {
  TOTAL: 'Pagamento da parcela',
  JUROS: 'Pagamento dos juros (rolagem)',
  PARCIAL: 'Pagamento parcial',
  QUITACAO: 'Quitação do contrato',
};

export interface DadosRecibo {
  pagamento: Pagamento;
  contrato: Emprestimo;
  resumo: ResumoEmprestimo;
  parcelaNumero: number;
  clienteCpf?: string | null;
}

function itens(p: Pagamento): [string, number][] {
  return (
    [
      ['Principal', p.principal_pago],
      ['Juros do contrato', p.juros_contrato_pago],
      ['Juros do mês (rolagem)', p.juros_rolagem_pago],
      ['Multa por atraso', p.multa_paga],
      ['Juros de atraso', p.juros_atraso_pago],
    ] as [string, number][]
  ).filter(([, v]) => v > 0);
}

/** Texto do recibo para mandar pelo WhatsApp. */
export function textoReciboWhatsApp(d: DadosRecibo, empresa: string): string {
  const p = d.pagamento;
  const linhas = [
    `*Recibo nº ${p.recibo}*${empresa ? ` — ${empresa}` : ''}`,
    '',
    `Cliente: ${d.resumo.cliente_nome}`,
    `${nomeContrato(d.contrato)} — parcela ${d.parcelaNumero}/${d.contrato.quantidade_parcelas}`,
    `${ROTULO_MODO[p.modo] ?? p.modo} em ${formatarDataBR(paraDataISO(p.data_pagamento)!)} (${ROTULO_FORMA[p.forma] ?? p.forma})`,
    '',
    ...itens(p).map(([r, v]) => `${r}: ${formatarBRL(centavos(v))}`),
    `*Total pago: ${formatarBRL(centavos(p.valor))}*`,
  ];
  if (p.desconto > 0) linhas.push(`Desconto concedido: ${formatarBRL(centavos(p.desconto))}`);
  if (p.vencimento_novo) linhas.push(`Novo vencimento: ${formatarDataBR(paraDataISO(p.vencimento_novo)!)}`);
  return linhas.join('\n');
}

export function ModalRecibo({ dados, aoFechar }: { dados: DadosRecibo | null; aoFechar: () => void }) {
  const configuracoes = useConfiguracoes();
  const empresa = configuracoes.data?.empresa_nome ?? '';
  const telefone = dados ? telefoneParaWhatsApp(dados.resumo.cliente_telefone ?? '') : null;

  const imprimir = () => {
    document.documentElement.classList.add('imprimindo');
    window.addEventListener('afterprint', () => document.documentElement.classList.remove('imprimindo'), { once: true });
    window.print();
  };

  return (
    <Modal
      aberto={dados !== null}
      aoFechar={aoFechar}
      titulo={dados ? `Recibo nº ${dados.pagamento.recibo}` : 'Recibo'}
      largura="md"
      rodape={
        dados && (
          <>
            {telefone && (
              <a
                href={`https://wa.me/${telefone}?text=${encodeURIComponent(textoReciboWhatsApp(dados, empresa))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-borda px-4 text-sm font-semibold hover:bg-superficie-2"
              >
                <MessageCircle className="size-4" aria-hidden /> Enviar no WhatsApp
              </a>
            )}
            <Botao icone={<Printer className="size-4" />} onClick={imprimir}>
              Imprimir
            </Botao>
          </>
        )
      }
    >
      {dados && <ReciboImpresso dados={dados} empresa={configuracoes.data} />}
    </Modal>
  );
}

function ReciboImpresso({ dados, empresa }: { dados: DadosRecibo; empresa: ReturnType<typeof useConfiguracoes>['data'] }) {
  const p = dados.pagamento;
  return (
    <article className="area-impressao flex flex-col gap-4 text-sm">
      <header className="flex items-start justify-between gap-4 border-b border-borda pb-3">
        <div>
          <p className="text-lg font-extrabold">{empresa?.empresa_nome || 'Recibo de pagamento'}</p>
          {empresa?.empresa_documento && <p className="text-texto-suave">{empresa.empresa_documento}</p>}
          {empresa?.empresa_telefone && <p className="text-texto-suave">{empresa.empresa_telefone}</p>}
        </div>
        <div className="text-right">
          <p className="font-bold">Recibo nº {p.recibo}</p>
          <p className="text-texto-suave">{formatarDataBR(paraDataISO(p.data_pagamento)!)}</p>
        </div>
      </header>

      {p.estornado_em && (
        <p className="rounded-xl bg-perigo-suave px-3 py-2 font-bold text-perigo">
          ESTORNADO em {formatarDataHoraBR(p.estornado_em)}
          {p.estorno_motivo ? ` — ${p.estorno_motivo}` : ''}
        </p>
      )}

      <p>
        Recebi de <strong>{dados.resumo.cliente_nome}</strong>
        {dados.clienteCpf ? `, CPF ${mascaraCPF(dados.clienteCpf)},` : ''} a quantia de <strong>{formatarBRL(centavos(p.valor))}</strong> referente a{' '}
        {(ROTULO_MODO[p.modo] ?? p.modo).toLowerCase()} da parcela {dados.parcelaNumero}/{dados.contrato.quantidade_parcelas} do{' '}
        {nomeContrato(dados.contrato).toLowerCase()}.
      </p>

      <table className="w-full">
        <tbody>
          {itens(p).map(([rotulo, valor]) => (
            <tr key={rotulo} className="border-b border-borda">
              <td className="py-1.5 text-texto-suave">{rotulo}</td>
              <td className="valor py-1.5 text-right">{formatarBRL(centavos(valor))}</td>
            </tr>
          ))}
          {p.multa_isenta + p.juros_isento > 0 && (
            <tr className="border-b border-borda">
              <td className="py-1.5 text-texto-suave">Encargos isentos</td>
              <td className="valor py-1.5 text-right">{formatarBRL(centavos(p.multa_isenta + p.juros_isento))}</td>
            </tr>
          )}
          {p.desconto > 0 && (
            <tr className="border-b border-borda">
              <td className="py-1.5 text-texto-suave">Desconto concedido</td>
              <td className="valor py-1.5 text-right">{formatarBRL(centavos(p.desconto))}</td>
            </tr>
          )}
          <tr>
            <td className="pt-2 font-bold">Total pago</td>
            <td className="valor pt-2 text-right text-base font-bold">{formatarBRL(centavos(p.valor))}</td>
          </tr>
        </tbody>
      </table>

      <dl className="grid grid-cols-2 gap-2 text-xs text-texto-suave">
        <div>
          <dt>Forma de pagamento</dt>
          <dd className="text-texto">{ROTULO_FORMA[p.forma] ?? p.forma}</dd>
        </div>
        <div>
          <dt>Vencimento da parcela</dt>
          <dd className="text-texto">{formatarDataBR(paraDataISO(p.vencimento_anterior)!)}</dd>
        </div>
        {p.vencimento_novo && (
          <div>
            <dt>Novo vencimento</dt>
            <dd className="text-texto">{formatarDataBR(paraDataISO(p.vencimento_novo)!)}</dd>
          </div>
        )}
        {p.dias_atraso > 0 && (
          <div>
            <dt>Dias de atraso</dt>
            <dd className="text-texto">{p.dias_atraso}</dd>
          </div>
        )}
      </dl>
      {p.observacao && <p className="text-xs text-texto-suave">Obs.: {p.observacao}</p>}

      <footer className="mt-6 border-t border-borda pt-6 text-center text-xs text-texto-suave">
        <div className="mx-auto mb-1 h-px w-64 bg-texto-suave" />
        Assinatura
      </footer>
    </article>
  );
}
