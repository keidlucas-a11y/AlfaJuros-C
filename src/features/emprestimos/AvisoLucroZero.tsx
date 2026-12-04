import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda } from '@/components/ui/Campo';
import { useAvisos } from '@/components/ui/Feedback';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { formatarPercentual } from '@/lib/formatacao';
import { useDefinirLucro, type Emprestimo } from './api';

/** Contrato normal, sem nenhum juro: o pagamento só devolve o dinheiro emprestado. */
export function contratoSemLucro(c: Emprestimo): boolean {
  return c.tipo === 'NORMAL' && c.valor_juros === 0 && (c.status === 'ATIVO' || c.status === 'QUITADO') && !c.excluido_em;
}

/**
 * Aviso na hora de receber: "este contrato está com 0% de lucro". Deixa informar o lucro do
 * empréstimo ali mesmo; o cliente continua pagando o mesmo total, só muda quanto é lucro.
 */
export function AvisoLucroZero({ contrato }: { contrato: Emprestimo }) {
  const avisos = useAvisos();
  const definir = useDefinirLucro();
  const [aberto, setAberto] = useState(false);
  const [lucro, setLucro] = useState<Centavos | null>(null);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<{ lucro: Centavos; taxa: number } | null>(null);

  if (salvo) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-2xl border border-sucesso/40 bg-sucesso-suave px-4 py-3 text-sm">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-sucesso" aria-hidden />
        <span>
          Lucro salvo: <strong>{formatarBRL(salvo.lucro)}</strong> ({formatarPercentual(salvo.taxa)}). Este e os próximos pagamentos já contam
          como lucro.
        </span>
      </p>
    );
  }
  if (!contratoSemLucro(contrato)) return null;

  const total = centavos(contrato.valor_total);
  const emprestado = lucro !== null ? centavos(total - lucro) : null;
  const invalido = lucro !== null && (lucro <= 0 || lucro >= total);
  const taxa = emprestado && emprestado > 0 && lucro ? Math.round((lucro / emprestado) * 1_000_000) / 10_000 : 0;

  const salvar = async () => {
    if (lucro === null || invalido) return;
    setErro(null);
    try {
      await definir.mutateAsync({ p_chave: chave, p_emprestimo_id: contrato.id, p_lucro: lucro });
      setChave(crypto.randomUUID());
      setSalvo({ lucro, taxa });
      avisos.sucesso(`Lucro de ${formatarBRL(lucro)} salvo no contrato nº ${contrato.numero}.`);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <section aria-label="Contrato com 0% de lucro" className="rounded-2xl border-2 border-alerta/60 bg-alerta-suave p-4 text-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-alerta" aria-hidden />
        <div className="flex-1">
          <p className="font-bold text-alerta">Atenção: este contrato está com 0% de lucro</p>
          <p className="mt-1 text-texto-suave">
            Do jeito que está, este pagamento não gera lucro nenhum: entra só como o seu dinheiro voltando. Se você emprestou menos do que{' '}
            {formatarBRL(total)}, informe o lucro.
          </p>
          {!aberto && (
            <Botao variante="secundario" tamanho="sm" className="mt-3" onClick={() => setAberto(true)}>
              Informar o lucro deste empréstimo
            </Botao>
          )}
        </div>
      </div>

      {aberto && (
        <div className="mt-3 flex flex-col gap-3 border-t border-alerta/30 pt-3">
          <CampoMoeda
            rotulo="Lucro total deste empréstimo"
            obrigatorio
            valor={lucro}
            aoMudar={setLucro}
            ajuda={`Quanto você ganha no contrato inteiro. Ex.: emprestou R$ 1.000 para receber ${formatarBRL(total)}.`}
            erro={invalido ? `O lucro precisa ser maior que zero e menor que ${formatarBRL(total)}.` : undefined}
          />
          {lucro !== null && !invalido && emprestado !== null && (
            <dl className="grid grid-cols-3 gap-2 rounded-xl bg-superficie p-3 text-xs">
              <div>
                <dt className="text-texto-suave">Você emprestou</dt>
                <dd className="valor text-sm font-semibold">{formatarBRL(emprestado)}</dd>
              </div>
              <div>
                <dt className="text-texto-suave">Seu lucro</dt>
                <dd className="valor text-sm font-semibold text-sucesso">
                  {formatarBRL(lucro)} ({formatarPercentual(taxa)})
                </dd>
              </div>
              <div>
                <dt className="text-texto-suave">Cliente paga</dt>
                <dd className="valor text-sm font-semibold">{formatarBRL(total)}</dd>
              </div>
              <p className="col-span-3 text-texto-suave">
                As parcelas continuam iguais. O lucro é dividido entre elas, e o que já foi pago também passa a contar como lucro.
              </p>
            </dl>
          )}
          {erro && (
            <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-perigo">
              {erro}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Botao variante="fantasma" tamanho="sm" onClick={() => setAberto(false)} disabled={definir.isPending}>
              Agora não
            </Botao>
            <Botao tamanho="sm" onClick={salvar} carregando={definir.isPending} disabled={lucro === null || invalido}>
              Salvar lucro
            </Botao>
          </div>
        </div>
      )}
    </section>
  );
}
