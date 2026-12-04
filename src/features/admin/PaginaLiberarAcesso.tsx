import { useMemo, useState, type FormEvent } from 'react';
import { BadgeCheck, Copy, Hourglass, KeyRound, Search, ShoppingCart, Undo2, UserPlus, Users, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, EstadoErro, EstadoVazio, Etiqueta, EsqueletoLista, IconeCor, Indicador } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { Tabela, type Coluna } from '@/components/ui/Tabela';
import { formatarDataHoraBR } from '@/lib/datas';
import { centavos, formatarBRL, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { planoPorId } from '@/features/assinatura/planos';
import {
  ROTULO_TEMPO, TEMPOS_ACESSO, situacaoDaLiberacao, useCancelarLiberacao, useEhAdmin, useLiberacoes, useLiberarAcesso,
  type Liberacao, type PlanoLiberacao,
} from './liberacoes';

const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function inicioDoMes(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** Formulário: o comprador pagou o Pix no X1 → digita o e-mail e libera. */
function FormularioLiberar() {
  const avisos = useAvisos();
  const liberar = useLiberarAcesso();
  const [email, setEmail] = useState('');
  const [plano, setPlano] = useState<PlanoLiberacao>('ANUAL');
  const [valor, setValor] = useState<Centavos | null>(planoPorId('ANUAL').preco);
  const [observacao, setObservacao] = useState('');
  const [erroEmail, setErroEmail] = useState<string>();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const limpo = email.trim().toLowerCase();
    if (!EMAIL_VALIDO.test(limpo)) {
      setErroEmail('Digite o e-mail que a pessoa usou (ou vai usar) no cadastro.');
      return;
    }
    setErroEmail(undefined);
    try {
      const r = await liberar.mutateAsync({ email: limpo, plano, valor: valor ?? 0, observacao: observacao.trim() });
      avisos.sucesso(
        r.aplicada
          ? `Acesso liberado para ${limpo}${r.termina_em ? ` até ${formatarDataHoraBR(r.termina_em)}` : ' (vitalício)'}.`
          : `Pronto! Quando ${limpo} criar a conta, o acesso já vem liberado.`,
      );
      setEmail('');
      setObservacao('');
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  }

  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <IconeCor cor="lima">
          <KeyRound className="size-5" aria-hidden />
        </IconeCor>
        <div>
          <h2 className="font-bold">Liberar acesso</h2>
          <p className="text-sm text-texto-suave">Recebeu o Pix? Digite o e-mail do comprador.</p>
        </div>
      </div>
      <form onSubmit={enviar} className="flex flex-col gap-3" aria-label="Liberar acesso" noValidate>
        <CampoTexto
          rotulo="E-mail do comprador"
          type="email"
          inputMode="email"
          autoComplete="off"
          placeholder="cliente@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erroEmail}
          ajuda="Pode liberar antes do cadastro: a conta já nasce liberada."
          obrigatorio
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoSelecao
            rotulo="Tempo de acesso"
            value={plano}
            onChange={(e) => {
              const novo = e.target.value as PlanoLiberacao;
              setPlano(novo);
              setValor(planoPorId(novo).preco);
            }}
            opcoes={TEMPOS_ACESSO}
          />
          <CampoMoeda rotulo="Valor recebido" valor={valor} aoMudar={setValor} />
        </div>
        <CampoTexto
          rotulo="Observação (opcional)"
          placeholder="Ex.: veio do anúncio 3, pagou às 14h"
          maxLength={300}
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
        />
        <Botao type="submit" carregando={liberar.isPending} icone={<BadgeCheck className="size-4" />}>
          Liberar acesso
        </Botao>
      </form>
    </Cartao>
  );
}

function ListaLiberacoes() {
  const lista = useLiberacoes();
  const cancelar = useCancelarLiberacao();
  const confirmar = useConfirmar();
  const avisos = useAvisos();
  const [busca, setBusca] = useState('');

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const dados = lista.data ?? [];
    return termo ? dados.filter((l) => l.email.includes(termo) || (l.nome ?? '').toLowerCase().includes(termo)) : dados;
  }, [lista.data, busca]);

  async function pedirCancelamento(l: Liberacao) {
    const ok = await confirmar({
      titulo: 'Cancelar liberação?',
      mensagem:
        l.status === 'APLICADA'
          ? `${l.email} perde o acesso agora (os dados dele continuam guardados). Use se você devolveu o Pix.`
          : `Quando ${l.email} se cadastrar, o acesso não será mais liberado.`,
      confirmar: 'Cancelar liberação',
      cancelar: 'Voltar',
      perigoso: true,
    });
    if (!ok) return;
    try {
      await cancelar.mutateAsync(l.id);
      avisos.sucesso('Liberação cancelada.');
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  }

  const colunas: Coluna<Liberacao>[] = [
    {
      chave: 'cliente',
      titulo: 'Comprador',
      principal: true,
      render: (l) => (
        <div className="min-w-0">
          <p className="truncate font-semibold">{l.nome || l.email}</p>
          {l.nome && <p className="truncate text-xs text-texto-suave">{l.email}</p>}
          {l.observacao && <p className="truncate text-xs text-texto-suave">{l.observacao}</p>}
        </div>
      ),
    },
    { chave: 'tempo', titulo: 'Tempo', render: (l) => ROTULO_TEMPO[l.plano] },
    { chave: 'valor', titulo: 'Valor', alinhamento: 'direita', render: (l) => <span className="valor">{formatarBRL(centavos(l.valor))}</span> },
    {
      chave: 'situacao',
      titulo: 'Situação',
      render: (l) => {
        const s = situacaoDaLiberacao(l);
        const fim = l.status === 'APLICADA' && l.acesso?.termina_em ? ` até ${formatarDataHoraBR(l.acesso.termina_em).slice(0, 10)}` : '';
        return (
          <Etiqueta tom={s.tom}>
            {s.texto}
            {fim}
          </Etiqueta>
        );
      },
    },
    { chave: 'data', titulo: 'Liberado em', ocultarNoCelular: true, render: (l) => formatarDataHoraBR(l.criada_em) },
    {
      chave: 'acoes',
      titulo: 'Ações',
      alinhamento: 'direita',
      render: (l) =>
        l.status === 'CANCELADA' ? null : (
          <Botao variante="fantasma" tamanho="sm" icone={<Undo2 className="size-4" />} onClick={() => void pedirCancelamento(l)} aria-label={`Cancelar liberação de ${l.email}`}>
            Cancelar
          </Botao>
        ),
    },
  ];

  const dados = lista.data ?? [];
  const validas = dados.filter((l) => l.status !== 'CANCELADA');
  const doMes = validas.filter((l) => Date.parse(l.criada_em) >= inicioDoMes());
  const ativos = validas.filter((l) => l.acesso?.tem_acesso).length;
  const aguardando = validas.filter((l) => l.status === 'PENDENTE').length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador rotulo="Vendas no mês" icone={<ShoppingCart className="size-4" aria-hidden />} valor={String(doMes.length)} />
        <Indicador rotulo="Recebido no mês" cor="esmeralda" icone={<Wallet className="size-4" aria-hidden />} valor={formatarBRL(centavos(doMes.reduce((s, l) => s + l.valor, 0)))} />
        <Indicador rotulo="Contas ativas" cor="ciano" icone={<Users className="size-4" aria-hidden />} valor={String(ativos)} />
        <Indicador rotulo="Aguardando cadastro" cor="ambar" icone={<Hourglass className="size-4" aria-hidden />} valor={String(aguardando)} />
      </div>

      <Cartao className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-bold">Vendas e liberações</h2>
          <label className="relative sm:w-72">
            <span className="sr-only">Buscar comprador</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por e-mail ou nome"
              className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm outline-none focus:border-marca"
            />
          </label>
        </div>
        {lista.isPending ? (
          <EsqueletoLista />
        ) : lista.isError ? (
          <EstadoErro mensagem={mensagemDeErro(lista.error)} aoTentarDeNovo={() => lista.refetch()} />
        ) : filtradas.length === 0 ? (
          <EstadoVazio
            titulo={busca ? 'Ninguém encontrado' : 'Nenhuma venda ainda'}
            descricao={busca ? 'Confira o e-mail digitado.' : 'Quando alguém pagar o Pix no X1, libere o acesso ao lado.'}
          />
        ) : (
          <Tabela rotulo="Vendas e liberações" colunas={colunas} linhas={filtradas} chaveLinha={(l) => l.id} />
        )}
      </Cartao>
    </div>
  );
}

/** Texto pronto para mandar no WhatsApp depois de liberar. */
function MensagemPronta() {
  const avisos = useAvisos();
  const texto = `Pagamento confirmado! ✅\n\n1. Acesse ${window.location.origin}/cadastro\n2. Crie sua conta com o MESMO e-mail que você me passou\n3. Confirme o e-mail que vai chegar\n\nPronto, seu acesso já vai estar liberado. Qualquer dúvida, me chama aqui.`;
  return (
    <Cartao className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <IconeCor cor="esmeralda">
          <UserPlus className="size-5" aria-hidden />
        </IconeCor>
        <div>
          <h2 className="font-bold">Mensagem para o comprador</h2>
          <p className="text-sm text-texto-suave">Mande depois de liberar.</p>
        </div>
      </div>
      <pre className="whitespace-pre-wrap rounded-xl border border-borda bg-superficie-2 p-3 font-sans text-sm">{texto}</pre>
      <Botao
        variante="secundario"
        icone={<Copy className="size-4" />}
        onClick={() => {
          void navigator.clipboard.writeText(texto).then(
            () => avisos.sucesso('Mensagem copiada.'),
            () => avisos.erro('Não consegui copiar. Selecione o texto e copie.'),
          );
        }}
      >
        Copiar mensagem
      </Botao>
    </Cartao>
  );
}

export function PaginaLiberarAcesso() {
  const admin = useEhAdmin();
  if (admin.isPending) return <EsqueletoLista />;
  if (!admin.data) {
    return <EstadoVazio titulo="Área do administrador" descricao="Só o dono do sistema pode liberar acessos." />;
  }
  return (
    <>
      <CabecalhoPagina titulo="Liberar acesso" descricao="Vendas por Pix no X1: o acesso é liberado pelo e-mail do comprador" />
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <div className="flex flex-col gap-6">
          <FormularioLiberar />
          <MensagemPronta />
        </div>
        <ListaLiberacoes />
      </div>
    </>
  );
}
