import { useState, type ReactNode } from 'react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { ehDataISOValida, formatarDataBR, hoje, paraDataISO, type DataISO } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { calcularEncargos } from '@/lib/juros';
import { useQuitarContrato, type Emprestimo } from './api';
import { parcelaParaCalculo, regraDoContrato } from './conversao';
import { FORMAS_PAGAMENTO, type FormaPagamento, type ParcelaSituacao } from './rotulos';

/** Modal genérico que pede um motivo (estorno, perda, exclusão, rejeição). */
export function ModalMotivo({
  aberto,
  aoFechar,
  titulo,
  descricao,
  rotuloConfirmar,
  perigoso,
  extra,
  aoConfirmar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  descricao: ReactNode;
  rotuloConfirmar: string;
  perigoso?: boolean;
  extra?: ReactNode;
  aoConfirmar: (motivo: string) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const curto = motivo.trim().length < 3;

  const confirmar = async () => {
    setErro(null);
    setEnviando(true);
    try {
      await aoConfirmar(motivo.trim());
      setMotivo('');
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      bloqueado={enviando}
      titulo={titulo}
      largura="sm"
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar} disabled={enviando}>
            Cancelar
          </Botao>
          <Botao variante={perigoso ? 'perigo' : 'primario'} onClick={confirmar} carregando={enviando} disabled={curto}>
            {rotuloConfirmar}
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="text-sm text-texto-suave">{descricao}</div>
        {extra}
        <CampoArea rotulo="Motivo" obrigatorio rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
        {erro && (
          <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo">
            {erro}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Quitação de todas as parcelas abertas, com desconto opcional. */
export function ModalQuitarContrato({
  aberto,
  aoFechar,
  contrato,
  parcelas,
  ultimoPagamento,
}: {
  aberto: boolean;
  aoFechar: () => void;
  contrato: Emprestimo;
  parcelas: ParcelaSituacao[];
  ultimoPagamento: string | null;
}) {
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Quitar contrato" descricao="Recebe todas as parcelas em aberto de uma vez." largura="md">
      <ConteudoQuitar contrato={contrato} parcelas={parcelas} ultimoPagamento={ultimoPagamento} aoFechar={aoFechar} />
    </Modal>
  );
}

function ConteudoQuitar({
  contrato,
  parcelas,
  ultimoPagamento,
  aoFechar,
}: {
  contrato: Emprestimo;
  parcelas: ParcelaSituacao[];
  ultimoPagamento: string | null;
  aoFechar: () => void;
}) {
  const avisos = useAvisos();
  const quitar = useQuitarContrato();
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [data, setData] = useState<string>(hoje());
  const [forma, setForma] = useState<FormaPagamento>('PIX');
  const [desconto, setDesconto] = useState<Centavos | null>(null);
  const [isentarMulta, setIsentarMulta] = useState(false);
  const [isentarJuros, setIsentarJuros] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const minimo = [paraDataISO(contrato.data_emprestimo), paraDataISO(ultimoPagamento)].filter(Boolean).sort().at(-1) ?? undefined;
  const dataValida = ehDataISOValida(data) && data <= hoje() && (!minimo || data >= minimo);
  const regra = regraDoContrato(contrato);
  const abertas = parcelas.filter((p) => p.status === 'EM_ABERTO' || p.status === 'PARCIAL');

  let saldo = 0;
  let multa = 0;
  let juros = 0;
  if (dataValida) {
    for (const p of abertas) {
      const base = parcelaParaCalculo(p);
      const e = calcularEncargos(base, regra, data as DataISO);
      saldo += base.saldo;
      multa += e.multa;
      juros += e.juros;
    }
  }
  const encargos = (isentarMulta ? 0 : multa) + (isentarJuros ? 0 : juros);
  const descontoValor = desconto ?? 0;
  const descontoInvalido = descontoValor > saldo;
  const total = saldo + encargos - descontoValor;

  const confirmar = async () => {
    setErro(null);
    try {
      await quitar.mutateAsync({
        p_chave: chave,
        p_emprestimo_id: contrato.id,
        p_forma: forma,
        p_valor_esperado: total,
        p_desconto: descontoValor,
        p_data: data,
        p_isentar_multa: isentarMulta,
        p_isentar_juros: isentarJuros,
      });
      setChave(crypto.randomUUID());
      avisos.sucesso('Contrato quitado.');
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto
          rotulo="Data"
          type="date"
          value={data}
          min={minimo}
          max={hoje()}
          onChange={(e) => setData(e.target.value)}
          erro={dataValida ? undefined : minimo && data < minimo ? `Não pode ser antes de ${formatarDataBR(minimo as DataISO)}.` : 'Data inválida.'}
        />
        <CampoSelecao rotulo="Forma de pagamento" opcoes={FORMAS_PAGAMENTO} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)} />
        <CampoMoeda
          rotulo="Desconto (opcional)"
          valor={desconto}
          aoMudar={setDesconto}
          ajuda="Abate primeiro os juros, depois o principal."
          erro={descontoInvalido ? `Máximo ${formatarBRL(centavos(saldo))}.` : undefined}
          className="sm:col-span-2"
        />
      </div>
      {multa + juros > 0 && (
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={isentarMulta} onChange={(e) => setIsentarMulta(e.target.checked)} />
            Isentar multas ({formatarBRL(centavos(multa))})
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={isentarJuros} onChange={(e) => setIsentarJuros(e.target.checked)} />
            Isentar juros de atraso ({formatarBRL(centavos(juros))})
          </label>
        </div>
      )}
      <dl className="rounded-2xl bg-superficie-2 p-4 text-sm">
        <div className="flex justify-between py-1">
          <dt className="text-texto-suave">Saldo de {abertas.length === 1 ? '1 parcela' : `${abertas.length} parcelas`}</dt>
          <dd>
            <Valor centavos={centavos(saldo)} />
          </dd>
        </div>
        {encargos > 0 && (
          <div className="flex justify-between py-1">
            <dt className="text-texto-suave">Multa e juros de atraso</dt>
            <dd>
              <Valor centavos={centavos(encargos)} />
            </dd>
          </div>
        )}
        {descontoValor > 0 && (
          <div className="flex justify-between py-1 text-sucesso">
            <dt>Desconto</dt>
            <dd>
              − <Valor centavos={centavos(descontoValor)} />
            </dd>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-borda pt-2 text-base font-bold">
          <dt>Cliente paga</dt>
          <dd>
            <Valor centavos={centavos(Math.max(0, total))} />
          </dd>
        </div>
      </dl>
      {erro && (
        <p role="alert" className="rounded-xl bg-perigo-suave px-3 py-2 text-sm text-perigo">
          {erro}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 border-t border-borda pt-4 sm:flex-row sm:justify-end">
        <Botao variante="secundario" onClick={aoFechar} disabled={quitar.isPending}>
          Cancelar
        </Botao>
        <Botao onClick={confirmar} carregando={quitar.isPending} disabled={!dataValida || descontoInvalido || abertas.length === 0}>
          Quitar por {formatarBRL(centavos(Math.max(0, total)))}
        </Botao>
      </div>
    </div>
  );
}
