import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda } from '@/components/ui/Campo';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { useDefinirLucro, type Emprestimo } from './api';

/** Contrato normal, sem nenhum juro: o pagamento só devolve o dinheiro emprestado. */
export function contratoSemLucro(c: Emprestimo): boolean {
  return c.tipo === 'NORMAL' && c.valor_juros === 0 && (c.status === 'ATIVO' || c.status === 'QUITADO') && !c.excluido_em;
}

/**
 * Na hora de receber: "este empréstimo foi lançado com 0% de lucro, qual o lucro real?".
 * O lucro entra primeiro (a 1ª parcela recebida já conta como lucro); o cliente paga o mesmo.
 */
export function AvisoLucroZero({ contrato }: { contrato: Emprestimo }) {
  const definir = useDefinirLucro();
  const [lucro, setLucro] = useState<Centavos | null>(null);
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<Centavos | null>(null);

  if (salvo !== null) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-2xl border border-sucesso/40 bg-sucesso-suave px-4 py-3 text-sm">
        <CheckCircle2 className="size-5 shrink-0 text-sucesso" aria-hidden />
        <span>
          Lucro de <strong>{formatarBRL(salvo)}</strong> salvo.
        </span>
      </p>
    );
  }
  if (!contratoSemLucro(contrato)) return null;

  const invalido = lucro !== null && (lucro <= 0 || lucro >= contrato.valor_total);

  const salvar = async () => {
    if (lucro === null || invalido) return;
    setErro(null);
    try {
      await definir.mutateAsync({ p_chave: chave, p_emprestimo_id: contrato.id, p_lucro: lucro });
      setChave(crypto.randomUUID());
      setSalvo(lucro);
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <section aria-label="Empréstimo lançado com 0% de lucro" className="rounded-2xl border-2 border-alerta/60 bg-alerta-suave p-4 text-sm">
      <p className="flex items-center gap-2 font-bold text-alerta">
        <AlertTriangle className="size-5 shrink-0" aria-hidden />
        Este empréstimo foi lançado com 0% de lucro
      </p>
      <div className="mt-3 flex items-end gap-2">
        <CampoMoeda
          rotulo="Qual o lucro real deste empréstimo?"
          valor={lucro}
          aoMudar={setLucro}
          erro={invalido ? `Tem que ser menor que ${formatarBRL(centavos(contrato.valor_total))}.` : undefined}
          className="flex-1"
        />
        <Botao onClick={salvar} carregando={definir.isPending} disabled={lucro === null || invalido} className="mb-px">
          Salvar
        </Botao>
      </div>
      {erro && (
        <p role="alert" className="mt-2 rounded-xl bg-perigo-suave px-3 py-2 text-perigo">
          {erro}
        </p>
      )}
    </section>
  );
}
