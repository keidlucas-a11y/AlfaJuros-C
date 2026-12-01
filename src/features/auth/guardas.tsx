import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useSessao } from './sessao';

export function TelaCarregando({ mensagem = 'Carregando…' }: { mensagem?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center gap-3 text-texto-suave" role="status">
      <Loader2 className="size-5 animate-spin" aria-hidden />
      <span className="text-sm">{mensagem}</span>
    </div>
  );
}

/** Destino depois do login: a página que a pessoa tentou abrir (só caminhos internos). */
export function destinoSeguro(valor: unknown): string {
  return typeof valor === 'string' && valor.startsWith('/') && !valor.startsWith('//') ? valor : '/';
}

/** Só deixa passar quem está logado; os outros vão para o login e voltam depois. */
export function RotaProtegida() {
  const sessao = useSessao();
  const local = useLocation();
  if (sessao.estado === 'carregando') return <TelaCarregando />;
  if (sessao.estado === 'anonimo') {
    return <Navigate to="/entrar" replace state={{ de: local.pathname + local.search }} />;
  }
  if (sessao.recuperandoSenha) return <Navigate to="/redefinir-senha" replace />;
  return <Outlet />;
}

/**
 * Telas de login/cadastro: quem já está logado segue para onde queria ir
 * (este é o ÚNICO lugar que decide o destino depois do login).
 */
export function RotaPublica() {
  const sessao = useSessao();
  const local = useLocation();
  if (sessao.estado === 'carregando') return <TelaCarregando />;
  if (sessao.estado === 'logado') {
    if (sessao.recuperandoSenha) return <Navigate to="/redefinir-senha" replace />;
    return <Navigate to={destinoSeguro((local.state as { de?: unknown } | null)?.de)} replace />;
  }
  return <Outlet />;
}
