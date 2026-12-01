import { useState } from 'react';
import { MessageCircle, PhoneCall } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { Valor } from '@/components/ui/Exibicao';
import { useAvisos } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { ehDataISOValida, formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { telefoneParaWhatsApp } from '@/lib/formatacao';
import { gerarPixCopiaECola, lerConfigPix } from '@/lib/pix';
import type { Configuracoes } from '@/features/configuracoes/api';
import { nomeContrato } from '@/features/emprestimos/rotulos';
import { useRegistrarCobranca } from './api';
import { CANAIS, categoriaSugerida, preencherMensagem, type Canal, type ItemCobranca, type Modelo } from './mensagens';

export function chavePix(cfg: Configuracoes | null): string {
  return lerConfigPix(cfg?.pix).chave ?? '';
}

/** PIX copia e cola no valor exato (vazio se a chave, o nome ou a cidade não estiverem configurados). */
export function pixDaCobranca(cfg: Configuracoes | null, valor: number, txid: string): string {
  const pix = lerConfigPix(cfg?.pix);
  return (
    gerarPixCopiaECola({
      tipo: pix.tipo,
      chave: pix.chave ?? '',
      nome: pix.nome_recebedor?.trim() || cfg?.empresa_nome || '',
      cidade: pix.cidade ?? '',
      valor,
      txid,
    }) ?? ''
  );
}

export function ModalCobrar({
  item,
  modelos,
  cfg,
  aoFechar,
}: {
  item: ItemCobranca | null;
  modelos: Modelo[];
  cfg: Configuracoes | null;
  aoFechar: () => void;
}) {
  return (
    <Modal aberto={item !== null} aoFechar={aoFechar} titulo={item ? `Cobrar ${item.contrato.cliente_nome}` : 'Cobrar'} largura="md">
      {item && <Conteudo key={item.parcela.id} item={item} modelos={modelos} cfg={cfg} aoFechar={aoFechar} />}
    </Modal>
  );
}

function Conteudo({ item, modelos, cfg, aoFechar }: { item: ItemCobranca; modelos: Modelo[]; cfg: Configuracoes | null; aoFechar: () => void }) {
  const avisos = useAvisos();
  const registrar = useRegistrarCobranca();
  const { parcela: p, contrato: c } = item;
  const sugerida = categoriaSugerida(item);
  const [modeloId, setModeloId] = useState(() => (modelos.find((m) => m.categoria === sugerida) ?? modelos[0])?.id ?? '');
  const modelo = modelos.find((m) => m.id === modeloId);
  const preencher = (texto: string) =>
    preencherMensagem(texto, {
      nomeCliente: c.cliente_nome,
      numeroContrato: c.numero,
      numeroParcela: `${p.numero}/${c.quantidade_parcelas}`,
      vencimento: paraDataISO(p.vencimento)!,
      valorParcela: p.saldo,
      totalDevido: p.total_devido,
      diasAtraso: p.dias_atraso,
      multa: p.multa,
      juros: p.juros_atraso,
      chavePix: chavePix(cfg),
      pixCopiaECola: pixDaCobranca(cfg, p.total_devido, `AJ${c.numero}P${p.numero}`),
      empresa: cfg?.empresa_nome ?? '',
    });
  const [mensagem, setMensagem] = useState(() => (modelo ? preencher(modelo.mensagem) : ''));
  const [canal, setCanal] = useState<Canal>('LIGACAO');
  const [resultado, setResultado] = useState('');
  const [promessa, setPromessa] = useState('');
  const telefone = telefoneParaWhatsApp(c.cliente_telefone ?? '');
  const promessaValida = promessa === '' || (ehDataISOValida(promessa) && promessa >= hoje());

  const trocarModelo = (id: string) => {
    setModeloId(id);
    const m = modelos.find((x) => x.id === id);
    if (m) setMensagem(preencher(m.mensagem));
  };

  const salvar = async (canalUsado: Canal) => {
    await registrar.mutateAsync({
      cliente_id: c.cliente_id,
      emprestimo_id: c.id,
      parcela_id: p.id,
      modelo_id: modelo && !modelo.padrao ? modelo.id : null,
      canal: canalUsado,
      status: 'ENVIADA',
      mensagem: canalUsado === 'WHATSAPP' ? mensagem : null,
      resultado: resultado.trim() || null,
      total_devido: p.total_devido,
      dias_atraso: p.dias_atraso,
      promessa_pagamento: promessa || null,
    });
  };

  const enviarWhatsApp = async () => {
    // Abre a janela antes do await: navegadores bloqueiam pop-up aberto depois de uma espera.
    const janela = window.open(`https://wa.me/${telefone ?? ''}?text=${encodeURIComponent(mensagem)}`, '_blank', 'noopener');
    try {
      await salvar('WHATSAPP');
      avisos.sucesso('Cobrança registrada.');
      aoFechar();
    } catch (e) {
      janela?.close();
      avisos.erro(mensagemDeErro(e));
    }
  };

  const registrarContato = async () => {
    try {
      await salvar(canal);
      avisos.sucesso('Contato registrado.');
      aoFechar();
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-y-1 rounded-2xl bg-superficie-2 p-4 text-sm">
        <dt className="text-texto-suave">{nomeContrato(c)}</dt>
        <dd className="text-right">
          Parcela {p.numero}/{c.quantidade_parcelas}
        </dd>
        <dt className="text-texto-suave">Vencimento</dt>
        <dd className="text-right">
          {formatarDataBR(paraDataISO(p.vencimento)!)}
          {p.dias_atraso > 0 && <span className="text-perigo"> · {p.dias_atraso} dias</span>}
        </dd>
        <dt className="font-semibold">Devido hoje</dt>
        <dd className="text-right font-semibold">
          <Valor centavos={centavos(p.total_devido)} />
        </dd>
      </dl>

      <CampoSelecao rotulo="Modelo" opcoes={modelos.map((m) => ({ valor: m.id, rotulo: m.nome }))} value={modeloId} onChange={(e) => trocarModelo(e.target.value)} />
      <CampoArea rotulo="Mensagem" rows={8} value={mensagem} onChange={(e) => setMensagem(e.target.value)} maxLength={4000} />
      {!telefone && <p className="rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta">Cliente sem telefone válido: o WhatsApp abre para você escolher o contato.</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto
          rotulo="Promessa de pagamento (opcional)"
          type="date"
          min={hoje()}
          value={promessa}
          onChange={(e) => setPromessa(e.target.value)}
          erro={promessaValida ? undefined : 'Use hoje ou uma data futura.'}
        />
        <CampoTexto rotulo="Resultado (opcional)" placeholder="Ex.: disse que paga sexta" value={resultado} maxLength={500} onChange={(e) => setResultado(e.target.value)} />
      </div>

      <div className="flex flex-col gap-2 border-t border-borda pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-end gap-2">
          <CampoSelecao rotulo="Outro canal" opcoes={CANAIS.filter((x) => x.valor !== 'WHATSAPP')} value={canal} onChange={(e) => setCanal(e.target.value as Canal)} />
          <Botao
            variante="secundario"
            icone={<PhoneCall className="size-4" />}
            onClick={registrarContato}
            carregando={registrar.isPending}
            disabled={!promessaValida}
          >
            Registrar contato
          </Botao>
        </div>
        <Botao icone={<MessageCircle className="size-4" />} onClick={enviarWhatsApp} carregando={registrar.isPending} disabled={!promessaValida || !mensagem.trim()}>
          Enviar no WhatsApp
        </Botao>
      </div>
    </div>
  );
}
