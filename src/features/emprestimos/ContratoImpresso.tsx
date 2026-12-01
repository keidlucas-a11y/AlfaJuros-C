import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Printer } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Valor } from '@/components/ui/Exibicao';
import { Modal } from '@/components/ui/Modal';
import { ROTULO_PERIODICIDADE, type Periodicidade } from '@/lib/cronograma';
import { formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos, formatarBRL } from '@/lib/dinheiro';
import { formatarPercentual, mascaraCPF, mascaraTelefone, telefoneParaWhatsApp } from '@/lib/formatacao';
import { getSupabase } from '@/lib/supabase';
import { useConfiguracoes } from '@/features/configuracoes/api';
import { enderecoResumido, type Cliente } from '@/features/clientes/esquema';
import type { Emprestimo } from './api';
import type { ParcelaSituacao, ResumoEmprestimo } from './rotulos';

function useClienteCompleto(id: string, ativo: boolean) {
  return useQuery({
    queryKey: ['clientes', 'um', id],
    enabled: ativo,
    queryFn: async (): Promise<Cliente | null> => {
      const { data, error } = await getSupabase().from('clientes').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

const reais = (v: number) => formatarBRL(centavos(v));

function regraMulta(c: Emprestimo): string {
  if (c.multa_tipo === 'PERCENTUAL') return `${formatarPercentual(Number(c.multa_percentual))} do saldo da parcela por dia de atraso`;
  return Number(c.multa_valor) > 0 ? `${reais(Number(c.multa_valor))} por dia de atraso` : 'sem multa diária';
}

/** Contrato de empréstimo pronto para imprimir e assinar. */
export function ModalContrato({
  aberto,
  aoFechar,
  contrato,
  resumo,
  parcelas,
}: {
  aberto: boolean;
  aoFechar: () => void;
  contrato: Emprestimo;
  resumo: ResumoEmprestimo;
  parcelas: ParcelaSituacao[];
}) {
  const cfg = useConfiguracoes();
  const cliente = useClienteCompleto(contrato.cliente_id, aberto);
  const telefone = telefoneParaWhatsApp(cliente.data?.whatsapp ?? cliente.data?.telefone ?? '');

  const imprimir = () => {
    document.documentElement.classList.add('imprimindo');
    window.addEventListener('afterprint', () => document.documentElement.classList.remove('imprimindo'), { once: true });
    window.print();
  };

  const primeiro = paraDataISO(contrato.primeiro_vencimento) ?? paraDataISO([...parcelas].sort((x, y) => x.numero - y.numero)[0]?.vencimento);
  const resumoTexto = `Olá, ${resumo.cliente_nome}! Segue o resumo do seu contrato nº ${contrato.numero}: valor emprestado ${reais(contrato.valor_principal)}, total ${reais(contrato.valor_total)} em ${contrato.quantidade_parcelas}x de ${reais(parcelas[0]?.valor ?? 0)}${primeiro ? `, 1º vencimento em ${formatarDataBR(primeiro)}` : ''}.`;

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={`Contrato nº ${contrato.numero}`}
      descricao="Documento pronto para imprimir (ou salvar em PDF) e assinar."
      largura="xl"
      rodape={
        <>
          {telefone && (
            <a
              href={`https://wa.me/${telefone}?text=${encodeURIComponent(resumoTexto)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-borda px-4 text-sm font-semibold hover:bg-superficie-2"
            >
              <MessageCircle className="size-4" aria-hidden /> Enviar resumo no WhatsApp
            </a>
          )}
          <Botao icone={<Printer className="size-4" />} onClick={imprimir}>
            Imprimir / salvar PDF
          </Botao>
        </>
      }
    >
      <Documento contrato={contrato} resumo={resumo} parcelas={parcelas} cliente={cliente.data ?? null} empresa={cfg.data ?? null} />
    </Modal>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-dashed border-borda py-1.5">
      <dt className="text-texto-suave">{rotulo}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

function Documento({
  contrato: c,
  resumo,
  parcelas,
  cliente,
  empresa,
}: {
  contrato: Emprestimo;
  resumo: ResumoEmprestimo;
  parcelas: ParcelaSituacao[];
  cliente: Cliente | null;
  empresa: ReturnType<typeof useConfiguracoes>['data'] | null;
}) {
  const credor = empresa?.empresa_nome || '____________________________';
  const devedor = cliente?.nome ?? resumo.cliente_nome;
  const lista = [...parcelas].sort((a, b) => a.numero - b.numero);
  const jurosAtraso = Number(c.juros_atraso_percentual);
  const cidade = cliente?.cidade || '______________';

  return (
    <article className="area-impressao mx-auto flex max-w-3xl flex-col gap-5 font-serif text-[13px] leading-relaxed">
      <header className="flex flex-col items-center gap-1 border-b-2 border-texto pb-3 text-center">
        <p className="font-sans text-xs font-bold uppercase tracking-[0.2em] text-texto-suave">Instrumento particular</p>
        <h2 className="font-sans text-xl font-black uppercase tracking-tight">Contrato de empréstimo nº {c.numero}</h2>
        <p className="text-texto-suave">Emitido em {formatarDataBR(hoje())}</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-borda p-3">
          <p className="mb-1 font-sans text-[11px] font-bold uppercase tracking-wider text-texto-suave">Credor (quem empresta)</p>
          <p className="font-bold">{credor}</p>
          {empresa?.empresa_documento && <p>CPF/CNPJ: {empresa.empresa_documento}</p>}
          {empresa?.empresa_endereco && <p>{empresa.empresa_endereco}</p>}
          {empresa?.empresa_telefone && <p>Tel.: {empresa.empresa_telefone}</p>}
        </div>
        <div className="rounded-xl border border-borda p-3">
          <p className="mb-1 font-sans text-[11px] font-bold uppercase tracking-wider text-texto-suave">Devedor (quem recebe)</p>
          <p className="font-bold">{devedor}</p>
          <p>CPF: {cliente?.cpf ? mascaraCPF(cliente.cpf) : '___.___.___-__'}</p>
          {cliente && enderecoResumido(cliente) && <p>{enderecoResumido(cliente)}</p>}
          {(cliente?.telefone || cliente?.whatsapp) && <p>Tel.: {mascaraTelefone((cliente.whatsapp ?? cliente.telefone)!)}</p>}
        </div>
      </section>

      <section>
        <h3 className="mb-1 font-sans text-sm font-black uppercase">1. Do valor e das condições</h3>
        <dl className="rounded-xl border border-borda px-3 py-1">
          <Linha rotulo="Data do empréstimo">{paraDataISO(c.data_emprestimo) ? formatarDataBR(paraDataISO(c.data_emprestimo)!) : '—'}</Linha>
          <Linha rotulo="Valor emprestado">
            <Valor centavos={centavos(c.valor_principal)} />
          </Linha>
          <Linha rotulo="Taxa de juros (sobre o valor emprestado)">{formatarPercentual(Number(c.taxa_juros))}</Linha>
          <Linha rotulo="Juros do contrato">
            <Valor centavos={centavos(c.valor_juros)} />
          </Linha>
          <Linha rotulo="Total a pagar">
            <Valor centavos={centavos(c.valor_total)} />
          </Linha>
          <Linha rotulo="Parcelas">
            {c.quantidade_parcelas} · {ROTULO_PERIODICIDADE[c.periodicidade as Periodicidade] ?? c.periodicidade}
          </Linha>
          {c.finalidade && <Linha rotulo="Finalidade">{c.finalidade}</Linha>}
        </dl>
      </section>

      <section>
        <h3 className="mb-1 font-sans text-sm font-black uppercase">2. Das parcelas</h3>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b-2 border-borda font-sans text-[11px] uppercase tracking-wider text-texto-suave">
              <th className="py-1">Parcela</th>
              <th className="py-1">Vencimento</th>
              <th className="py-1 text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="border-b border-borda">
                <td className="py-1">
                  {p.numero}/{c.quantidade_parcelas}
                </td>
                <td className="py-1">{formatarDataBR((paraDataISO(p.vencimento_original) ?? paraDataISO(p.vencimento))!)}</td>
                <td className="py-1 text-right">
                  <Valor centavos={centavos(p.valor)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-sans text-sm font-black uppercase">3. Do atraso</h3>
        <p>
          Em caso de atraso, sobre a parcela vencida incidirá multa de <strong>{regraMulta(c)}</strong>
          {jurosAtraso > 0 ? (
            <>
              {' '}
              e juros de atraso de <strong>{formatarPercentual(jurosAtraso)} a cada 30 dias</strong>
            </>
          ) : null}
          , contados a partir do dia seguinte ao vencimento até a data do pagamento.
        </p>
        <h3 className="font-sans text-sm font-black uppercase">4. Do pagamento</h3>
        <p>
          O devedor se compromete a pagar cada parcela até a data de vencimento. Cada pagamento será comprovado por recibo emitido pelo credor. O pagamento antecipado
          de todas as parcelas é permitido, nas condições combinadas entre as partes.
        </p>
        <h3 className="font-sans text-sm font-black uppercase">5. Da concordância</h3>
        <p>As partes declaram ter lido e concordado com todas as condições deste contrato, que assinam em duas vias de igual teor.</p>
      </section>

      {c.observacoes && (
        <section>
          <h3 className="mb-1 font-sans text-sm font-black uppercase">Observações</h3>
          <p className="whitespace-pre-wrap">{c.observacoes}</p>
        </section>
      )}

      <p className="text-right">
        {cidade}, ____ de ______________ de ______.
      </p>

      <section className="mt-8 grid gap-10 sm:grid-cols-2">
        {[
          ['Credor', credor],
          ['Devedor', devedor],
        ].map(([papel, nome]) => (
          <div key={papel} className="flex flex-col items-center gap-1 text-center">
            <span className="h-px w-full bg-texto" aria-hidden />
            <p className="font-bold">{nome}</p>
            <p className="font-sans text-[11px] uppercase tracking-wider text-texto-suave">{papel}</p>
          </div>
        ))}
        {['Testemunha 1', 'Testemunha 2'].map((t) => (
          <div key={t} className="flex flex-col items-center gap-1 text-center">
            <span className="h-px w-full bg-texto" aria-hidden />
            <p className="font-sans text-[11px] uppercase tracking-wider text-texto-suave">{t} · CPF:</p>
          </div>
        ))}
      </section>
    </article>
  );
}
