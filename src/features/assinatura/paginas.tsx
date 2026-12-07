import { Link, Outlet, useLocation } from 'react-router-dom';
import { Check, CreditCard, Crown, Infinity as InfinityIcon, Lock, MessageCircle, QrCode, RefreshCw, ShieldCheck } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, Etiqueta } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { formatarBRL } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { sair, useUsuario } from '@/features/auth/sessao';
import { diasRestantes, useSituacaoAcesso, type SituacaoAcesso } from './acesso';
import { linkCheckout, linkWhatsappVendas, NOME_PLANO, PLANOS, type DetalhesPlano } from './planos';

const RECURSOS = [
  'Clientes, empréstimos e acordos ilimitados',
  'Cobrança com mensagens prontas para WhatsApp',
  'Caixa, brique, relatórios e backup',
  'Seus dados protegidos e só seus',
];

function nomeDoUsuario(u: { user_metadata?: Record<string, unknown> }): string | undefined {
  const nome = u.user_metadata?.nome ?? u.user_metadata?.full_name;
  return typeof nome === 'string' && nome.trim() ? nome : undefined;
}

function plural(n: number, singular: string, pluralTexto: string) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

/** Frase curta sobre a situação atual (usada no cartão e no aviso do topo). */
export function descreverSituacao(s: SituacaoAcesso): string {
  const dias = diasRestantes(s);
  switch (s.motivo) {
    case 'TESTE':
      return dias === 0 ? 'Seu teste grátis termina hoje.' : `Teste grátis: ${plural(dias ?? 0, 'dia restante', 'dias restantes')}.`;
    case 'TESTE_EXPIRADO':
      return 'Seu teste grátis terminou.';
    case 'ATIVA':
      return `Plano ${s.plano ? NOME_PLANO[s.plano] : ''} ativo${s.termina_em ? ` até ${formatarDataHoraBR(s.termina_em)}` : ''}.`;
    case 'VITALICIA':
      return 'Plano Vitalício ativo. Seu acesso não expira.';
    case 'PAGAMENTO_ATRASADO':
      return `A renovação não foi paga. Seu acesso vai até ${s.termina_em ? formatarDataHoraBR(s.termina_em) : 'o fim do período'}.`;
    case 'CANCELADA_NO_FIM':
      return `Assinatura cancelada. Você ainda tem acesso até ${s.termina_em ? formatarDataHoraBR(s.termina_em) : 'o fim do período'}.`;
    case 'EXPIRADA':
      return 'Sua assinatura venceu.';
    case 'CANCELADA':
      return 'Sua assinatura foi cancelada.';
    case 'SEM_ASSINATURA':
      return 'Você ainda não tem um plano.';
    case 'BLOQUEADA':
      return 'Sua conta foi bloqueada. Fale com o suporte pelo WhatsApp para entender o motivo.';
  }
}

/** Um plano: preço e botão que abre o checkout da Cakto (Pix ou cartão) já com o e-mail da conta. */
function CartaoPlano({ plano, link }: { plano: DetalhesPlano; link: string }) {
  const destaque = Boolean(plano.destaque);
  return (
    <Cartao
      aria-label={`Plano ${plano.nome}`}
      className={cn('relative flex flex-col gap-4', destaque && 'border-marca ring-2 ring-marca/30')}
    >
      {plano.destaque && (
        <span className="absolute -top-3 left-5">
          <Etiqueta tom="marca">{plano.destaque}</Etiqueta>
        </span>
      )}
      <div>
        <p className="font-semibold">{plano.nome}</p>
        <p className="mt-1">
          <span className="valor text-3xl font-extrabold">{formatarBRL(plano.preco)}</span>{' '}
          <span className="text-sm text-texto-suave">{plano.periodo}</span>
        </p>
        {plano.observacao && <p className="mt-1 text-xs text-texto-suave">{plano.observacao}</p>}
      </div>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'mt-auto inline-flex h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold transition-colors',
          destaque ? 'reflexo bg-marca text-sobre-marca hover:bg-marca-forte' : 'border border-marca/60 text-marca hover:bg-marca-suave',
        )}
      >
        <QrCode className="size-5" aria-hidden />
        Pagar com Pix
      </a>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="-mt-2 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-texto-suave hover:text-texto hover:underline"
      >
        <CreditCard className="size-4" aria-hidden />
        ou no cartão
      </a>
    </Cartao>
  );
}

/** Os 3 planos lado a lado + o que vem incluso + como funciona o pagamento. */
function EscolhaDePlano({ email, nome, usuarioId }: { email?: string; nome?: string; usuarioId: string }) {
  const whatsapp = linkWhatsappVendas(email);
  return (
    <section aria-label="Planos" className="flex flex-col gap-5">
      <div className="grid gap-5 pt-2 md:grid-cols-3">
        {PLANOS.map((p) => (
          <CartaoPlano key={p.plano} plano={p} link={linkCheckout(p, { email, nome, usuarioId })} />
        ))}
      </div>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        {RECURSOS.map((r) => (
          <li key={r} className="flex gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-sucesso" aria-hidden />
            {r}
          </li>
        ))}
      </ul>
      <div className="rounded-2xl border border-borda bg-superficie-2 px-4 py-3 text-sm">
        <p className="font-semibold">Como funciona</p>
        <p className="mt-1 text-texto-suave">
          O pagamento abre na Cakto, com segurança. No <strong className="text-texto">Pix</strong> o acesso é liberado assim que
          você paga; no <strong className="text-texto">cartão</strong>, assim que for aprovado. Esta tela destrava sozinha. Se
          não destravar, toque em &quot;Já paguei, verificar&quot;.
        </p>
        <p className="mt-2 text-texto-suave">
          <strong className="text-texto">Garantia de 7 dias:</strong> se não gostar, peça o reembolso em até 7 dias e
          devolvemos 100% do valor.
        </p>
        {email && <p className="mt-1 text-xs text-texto-suave">Use o e-mail desta conta: {email}.</p>}
      </div>
      {whatsapp && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 self-center text-sm font-medium text-texto-suave hover:text-texto hover:underline"
        >
          <MessageCircle className="size-4" aria-hidden />
          Dúvidas? Fale com a gente no WhatsApp
        </a>
      )}
    </section>
  );
}

export function PaginaAssinatura({ bloqueado = false }: { bloqueado?: boolean }) {
  const usuario = useUsuario();
  const situacao = useSituacaoAcesso();
  // Conta nova (sem teste grátis desde 2026-12-06): ainda não escolheu o primeiro plano.
  const contaNova = situacao.data?.motivo === 'SEM_ASSINATURA';

  return (
    <>
      <CabecalhoPagina
        titulo={bloqueado ? (contaNova ? 'Escolha seu plano' : 'Seu acesso está pausado') : 'Assinatura'}
        descricao={
          bloqueado
            ? contaNova
              ? 'Falta só escolher o plano para começar a usar. Garantia de 7 dias: não gostou, devolvemos seu dinheiro.'
              : 'Seus dados continuam guardados e seguros. Escolha um plano para voltar a usar o sistema.'
            : 'Acompanhe seu plano, renove ou troque quando quiser.'
        }
      />

      <Cartao className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {situacao.isPending ? (
          <Esqueleto className="h-6 w-64" />
        ) : situacao.isError ? (
          <EstadoErro mensagem={mensagemDeErro(situacao.error)} aoTentarDeNovo={() => situacao.refetch()} />
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'rounded-2xl p-2.5',
                  situacao.data.tem_acesso ? 'bg-sucesso-suave text-sucesso' : 'bg-perigo-suave text-perigo',
                )}
              >
                {situacao.data.tem_acesso ? <ShieldCheck className="size-5" aria-hidden /> : <Lock className="size-5" aria-hidden />}
              </span>
              <div>
                <p className="font-semibold">{descreverSituacao(situacao.data)}</p>
                <p className="text-sm text-texto-suave">Conta: {usuario.email}</p>
              </div>
            </div>
            <Botao variante="secundario" icone={<RefreshCw className="size-4" />} carregando={situacao.isFetching} onClick={() => situacao.refetch()}>
              Já paguei, verificar
            </Botao>
          </>
        )}
      </Cartao>

      {situacao.data && situacao.data.motivo !== 'VITALICIA' && (
        <EscolhaDePlano email={usuario.email} nome={nomeDoUsuario(usuario)} usuarioId={usuario.id} />
      )}

      {bloqueado && (
        <div className="mt-8 text-center">
          <button type="button" onClick={() => void sair()} className="text-sm font-medium text-texto-suave hover:text-texto hover:underline">
            Sair da conta
          </button>
        </div>
      )}
    </>
  );
}

/**
 * Dentro do sistema: sem acesso, qualquer tela mostra a página de assinatura
 * (o banco também recusa as operações — este bloqueio é só a parte visual).
 */
export function GuardaAssinatura() {
  const situacao = useSituacaoAcesso();
  const local = useLocation();

  if (situacao.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Verificando assinatura">
        <Esqueleto className="h-8 w-48" />
        <Esqueleto className="h-32 w-full" />
      </div>
    );
  }
  if (situacao.isError) {
    return <EstadoErro mensagem={mensagemDeErro(situacao.error)} aoTentarDeNovo={() => situacao.refetch()} />;
  }
  if (!situacao.data.tem_acesso && local.pathname !== '/assinatura') {
    return <PaginaAssinatura bloqueado />;
  }
  return <Outlet />;
}

/** Faixa no topo: teste acabando, renovação recusada ou cancelamento agendado. */
export function AvisoAssinatura() {
  const situacao = useSituacaoAcesso();
  const s = situacao.data;
  if (!s?.tem_acesso) return null;
  const dias = diasRestantes(s);
  // O teste grátis aparece no selo da barra superior; aqui só o que pede ação.
  const mostrar =
    (s.motivo === 'TESTE' && (dias ?? 0) <= 1) || s.motivo === 'PAGAMENTO_ATRASADO' || (s.motivo === 'CANCELADA_NO_FIM' && dias !== null && dias <= 7);
  if (!mostrar) return null;
  const urgente = s.motivo !== 'TESTE' || (dias ?? 0) <= 1;
  return (
    <div
      role="status"
      className={cn(
        'nao-imprimir mb-5 flex flex-col gap-2 rounded-2xl px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
        urgente ? 'bg-alerta-suave text-alerta' : 'bg-marca-suave text-marca-forte',
      )}
    >
      <span className="font-medium">{descreverSituacao(s)}</span>
      <Link to="/assinatura" className="font-semibold underline-offset-2 hover:underline">
        Renovar
      </Link>
    </div>
  );
}

/** Selo do plano na barra superior (como na versão antiga): teste, plano e dias restantes. */
export function SeloPlano() {
  const situacao = useSituacaoAcesso();
  const s = situacao.data;
  if (!s) return null;
  const dias = diasRestantes(s);
  const estilo =
    s.motivo === 'VITALICIA'
      ? 'border-amber-500/40 bg-amber-500/10 text-alerta hover:border-amber-400'
      : s.motivo === 'TESTE'
        ? 'border-marca/40 bg-marca/10 text-marca hover:border-marca brilho-neon'
        : s.tem_acesso
          ? 'border-emerald-500/40 bg-emerald-500/10 text-sucesso hover:border-emerald-400'
          : 'border-rose-500/40 bg-rose-500/10 text-perigo hover:border-rose-400';
  const curto =
    s.motivo === 'VITALICIA'
      ? 'Vitalício'
      : s.motivo === 'TESTE'
        ? `Teste grátis • ${dias ?? 0}d`
        : s.tem_acesso
          ? `${s.plano ? NOME_PLANO[s.plano] : 'Plano'} • ${dias ?? 0}d`
          : 'Renovar plano';
  return (
    <Link to="/assinatura" aria-label={descreverSituacao(s)} title={descreverSituacao(s)} className={cn('nao-imprimir flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-2 py-1 text-[10px] font-extrabold transition-colors sm:px-3 sm:py-1.5 sm:text-[11px]', estilo)}>
      {s.motivo === 'VITALICIA' ? (
        <InfinityIcon className="size-3.5" aria-hidden />
      ) : s.motivo === 'TESTE' ? (
        <span className="ponto-vivo size-2 shrink-0 rounded-full bg-current" aria-hidden />
      ) : (
        <Crown className="size-3.5" aria-hidden />
      )}
      <span aria-hidden>{curto}</span>
    </Link>
  );
}
