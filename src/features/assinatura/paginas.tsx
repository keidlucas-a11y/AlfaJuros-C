import { Link, Outlet, useLocation } from 'react-router-dom';
import { Check, Clock, Crown, ExternalLink, Infinity as InfinityIcon, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, Etiqueta } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { formatarDataHoraBR } from '@/lib/datas';
import { formatarBRL } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { sair, useNomeUsuario, useUsuario } from '@/features/auth/sessao';
import { diasRestantes, useSituacaoAcesso, type SituacaoAcesso } from './acesso';
import { linkCheckout, NOME_PLANO, PLANOS } from './planos';

const RECURSOS = [
  'Clientes, empréstimos e acordos ilimitados',
  'Cobrança com mensagens prontas para WhatsApp',
  'Caixa, brique, relatórios e backup',
  'Seus dados protegidos e só seus',
];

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
  }
}

export function PaginaAssinatura({ bloqueado = false }: { bloqueado?: boolean }) {
  const usuario = useUsuario();
  const nome = useNomeUsuario();
  const situacao = useSituacaoAcesso();

  return (
    <>
      <CabecalhoPagina
        titulo={bloqueado ? 'Seu acesso está pausado' : 'Assinatura'}
        descricao={
          bloqueado
            ? 'Seus dados continuam guardados e seguros. Escolha um plano para voltar a registrar operações.'
            : 'Acompanhe seu plano e renove quando quiser.'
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

      {situacao.data?.motivo !== 'VITALICIA' && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {PLANOS.map((p) => {
              const atual = situacao.data?.tem_acesso && situacao.data.plano === p.plano;
              return (
                <Cartao key={p.plano} className={cn('relative flex flex-col gap-4', p.destaque && 'border-marca ring-2 ring-marca/30')}>
                  {p.destaque && (
                    <span className="absolute -top-3 left-5">
                      <Etiqueta tom="marca">{p.destaque}</Etiqueta>
                    </span>
                  )}
                  <div>
                    <p className="font-semibold">{p.nome}</p>
                    <p className="mt-1">
                      <span className="valor text-3xl font-extrabold">{formatarBRL(p.preco)}</span>{' '}
                      <span className="text-sm text-texto-suave">{p.periodo}</span>
                    </p>
                    {p.observacao && <p className="mt-1 text-xs text-texto-suave">{p.observacao}</p>}
                  </div>
                  <ul className="flex flex-col gap-2 text-sm">
                    {RECURSOS.map((r) => (
                      <li key={r} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-sucesso" aria-hidden />
                        {r}
                      </li>
                    ))}
                  </ul>
                  <a
                    href={linkCheckout(p, { email: usuario.email, nome, usuarioId: usuario.id })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      'mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors',
                      p.destaque ? 'bg-marca text-sobre-marca hover:bg-marca-forte' : 'border border-borda hover:bg-superficie-2',
                    )}
                  >
                    {atual ? 'Renovar' : 'Assinar'} {p.nome}
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                </Cartao>
              );
            })}
          </div>
          <p className="mt-4 flex items-start gap-2 text-sm text-texto-suave">
            <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
            O pagamento é feito na Cakto. Use o mesmo e-mail da sua conta ({usuario.email}). Assim que o pagamento for aprovado, o acesso é
            liberado aqui automaticamente.
          </p>
        </>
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
        Ver planos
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
