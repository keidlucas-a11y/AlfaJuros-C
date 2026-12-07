import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MailCheck } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoTexto } from '@/components/ui/Campo';
import { useAvisos } from '@/components/ui/Feedback';
import { codigoDoErro, mensagemDeErro } from '@/lib/erros';
import { getSupabase } from '@/lib/supabase';
import { Alerta, CampoSenha, LayoutAutenticacao } from './componentes';
import {
  esquemaCadastro,
  esquemaEntrar,
  esquemaRecuperar,
  esquemaRedefinir,
  type DadosCadastro,
  type DadosEntrar,
  type DadosRecuperar,
  type DadosRedefinir,
} from './esquemas';
import { useSessao } from './sessao';

const urlDoApp = (caminho: string) => `${window.location.origin}${caminho}`;

// ---------------------------------------------------------------------------

export function PaginaEntrar() {
  const [erro, setErro] = useState<string | null>(null);
  const [naoConfirmado, setNaoConfirmado] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<DadosEntrar>({ resolver: zodResolver(esquemaEntrar) });

  const enviar = handleSubmit(async ({ email, senha }) => {
    setErro(null);
    setNaoConfirmado(null);
    const { error } = await getSupabase().auth.signInWithPassword({ email, password: senha });
    if (error) {
      if (codigoDoErro(error) === 'email_not_confirmed') setNaoConfirmado(email);
      setErro(mensagemDeErro(error));
    }
    // Com sucesso, a sessão muda e <RotaPublica> leva para a página de destino.
  });

  return (
    <LayoutAutenticacao
      titulo="Entrar"
      descricao="Acesse sua conta para gerenciar seus empréstimos."
      rodape={
        <>
          Ainda não tem conta?{' '}
          <Link to="/cadastro" className="font-semibold text-marca hover:underline">
            Criar conta
          </Link>
        </>
      }
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {erro && (
          <Alerta tipo="erro">
            {erro}
            {naoConfirmado && <ReenviarConfirmacao email={naoConfirmado} />}
          </Alerta>
        )}
        <CampoTexto
          rotulo="E-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoFocus
          erro={formState.errors.email?.message}
          {...register('email')}
        />
        <CampoSenha
          rotulo="Senha"
          autoComplete="current-password"
          erro={formState.errors.senha?.message}
          {...register('senha')}
        />
        <div className="-mt-1 text-right">
          <Link to="/recuperar-senha" className="text-sm font-medium text-marca hover:underline">
            Esqueci minha senha
          </Link>
        </div>
        <Botao type="submit" tamanho="lg" larguraTotal carregando={formState.isSubmitting}>
          Entrar
        </Botao>
      </form>
    </LayoutAutenticacao>
  );
}

function ReenviarConfirmacao({ email }: { email: string }) {
  const [estado, setEstado] = useState<'parado' | 'enviando' | 'enviado' | 'erro'>('parado');
  const reenviar = async () => {
    setEstado('enviando');
    const { error } = await getSupabase().auth.resend({ type: 'signup', email, options: { emailRedirectTo: urlDoApp('/') } });
    setEstado(error ? 'erro' : 'enviado');
  };
  if (estado === 'enviado') return <p className="mt-1 font-medium">E-mail de confirmação reenviado.</p>;
  return (
    <button type="button" onClick={reenviar} disabled={estado === 'enviando'} className="mt-1 block font-semibold underline">
      {estado === 'erro' ? 'Falhou. Tentar reenviar de novo' : 'Reenviar e-mail de confirmação'}
    </button>
  );
}

// ---------------------------------------------------------------------------

export function PaginaCadastro() {
  const [erro, setErro] = useState<string | null>(null);
  const [aguardandoConfirmacao, setAguardandoConfirmacao] = useState<string | null>(null);
  const { register, handleSubmit, control, formState } = useForm<DadosCadastro>({ resolver: zodResolver(esquemaCadastro) });
  const senhaDigitada = useWatch({ control, name: 'senha' });

  const enviar = handleSubmit(async (bruto) => {
    const dados = esquemaCadastro.parse(bruto);
    setErro(null);
    const { data, error } = await getSupabase().auth.signUp({
      email: dados.email,
      password: dados.senha,
      options: { data: { nome: dados.nome }, emailRedirectTo: urlDoApp('/') },
    });
    if (error) {
      setErro(mensagemDeErro(error));
      return;
    }
    // Com confirmação de e-mail ligada, não há sessão até a pessoa clicar no link.
    // (O Supabase devolve usuário sem identidades quando o e-mail já existe.)
    if (data.user && data.user.identities?.length === 0) {
      setErro('Já existe uma conta com este e-mail. Entre ou recupere a senha.');
      return;
    }
    if (!data.session) setAguardandoConfirmacao(dados.email);
    // Com sessão (confirmação de e-mail desligada), <RotaPublica> leva ao sistema.
  });

  if (aguardandoConfirmacao) {
    return (
      <LayoutAutenticacao titulo="Confirme seu e-mail">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="rounded-2xl bg-marca-suave p-4 text-marca-forte">
            <MailCheck className="size-8" aria-hidden />
          </span>
          <p className="text-sm">
            Enviamos um link de confirmação para <strong className="break-all">{aguardandoConfirmacao}</strong>. Abra o e-mail e clique no link
            para ativar sua conta. Se não encontrar, veja a caixa de spam.
          </p>
          <ReenviarConfirmacao email={aguardandoConfirmacao} />
          <Link to="/entrar" className="text-sm font-semibold text-marca hover:underline">
            Voltar para o login
          </Link>
        </div>
      </LayoutAutenticacao>
    );
  }

  return (
    <LayoutAutenticacao
      titulo="Criar conta"
      descricao="Crie sua conta e escolha seu plano. Garantia de 7 dias: não gostou, devolvemos seu dinheiro."
      rodape={
        <>
          Já tem conta?{' '}
          <Link to="/entrar" className="font-semibold text-marca hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {erro && <Alerta tipo="erro">{erro}</Alerta>}
        <CampoTexto rotulo="Seu nome" autoComplete="name" autoFocus erro={formState.errors.nome?.message} {...register('nome')} />
        <CampoTexto
          rotulo="E-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          erro={formState.errors.email?.message}
          {...register('email')}
        />
        <CampoSenha
          rotulo="Senha"
          autoComplete="new-password"
          mostrarForca
          valorAtual={senhaDigitada}
          ajuda="Pelo menos 8 caracteres, com letras e números."
          erro={formState.errors.senha?.message}
          {...register('senha')}
        />
        <CampoSenha rotulo="Confirmar senha" autoComplete="new-password" erro={formState.errors.confirmacao?.message} {...register('confirmacao')} />
        <Botao type="submit" tamanho="lg" larguraTotal carregando={formState.isSubmitting}>
          Criar conta
        </Botao>
      </form>
    </LayoutAutenticacao>
  );
}

// ---------------------------------------------------------------------------

export function PaginaRecuperarSenha() {
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<DadosRecuperar>({ resolver: zodResolver(esquemaRecuperar) });

  const enviar = handleSubmit(async ({ email }) => {
    setErro(null);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, { redirectTo: urlDoApp('/redefinir-senha') });
    // Por segurança, a resposta não revela se o e-mail tem conta; só erros de envio aparecem.
    if (error && codigoDoErro(error) !== 'user_not_found') {
      setErro(mensagemDeErro(error));
      return;
    }
    setEnviadoPara(email);
  });

  return (
    <LayoutAutenticacao
      titulo="Recuperar senha"
      descricao="Enviaremos um link para você criar uma nova senha."
      rodape={
        <Link to="/entrar" className="font-semibold text-marca hover:underline">
          Voltar para o login
        </Link>
      }
    >
      {enviadoPara ? (
        <Alerta tipo="sucesso">
          Se existir uma conta com <strong className="break-all">{enviadoPara}</strong>, você vai receber o link em instantes. Veja também o spam.
        </Alerta>
      ) : (
        <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
          {erro && <Alerta tipo="erro">{erro}</Alerta>}
          <CampoTexto
            rotulo="E-mail"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoFocus
            erro={formState.errors.email?.message}
            {...register('email')}
          />
          <Botao type="submit" tamanho="lg" larguraTotal carregando={formState.isSubmitting}>
            Enviar link
          </Botao>
        </form>
      )}
    </LayoutAutenticacao>
  );
}

// ---------------------------------------------------------------------------

export function PaginaRedefinirSenha() {
  const sessao = useSessao();
  const navegar = useNavigate();
  const avisos = useAvisos();
  const [erro, setErro] = useState<string | null>(null);
  const { register, handleSubmit, control, formState } = useForm<DadosRedefinir>({ resolver: zodResolver(esquemaRedefinir) });
  const senhaDigitada = useWatch({ control, name: 'senha' });

  const enviar = handleSubmit(async ({ senha }) => {
    setErro(null);
    const { error } = await getSupabase().auth.updateUser({ password: senha });
    if (error) {
      setErro(mensagemDeErro(error));
      return;
    }
    avisos.sucesso('Senha alterada.');
    navegar('/', { replace: true });
  });

  if (sessao.estado === 'carregando') {
    return <LayoutAutenticacao titulo="Nova senha">Validando o link…</LayoutAutenticacao>;
  }
  if (sessao.estado === 'anonimo') {
    return (
      <LayoutAutenticacao titulo="Link inválido ou expirado">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-texto-suave">Este link de recuperação não vale mais. Peça um novo para criar sua senha.</p>
          <Link to="/recuperar-senha" className="text-sm font-semibold text-marca hover:underline">
            Pedir novo link
          </Link>
        </div>
      </LayoutAutenticacao>
    );
  }

  return (
    <LayoutAutenticacao titulo="Nova senha" descricao={`Crie uma nova senha para ${sessao.usuario.email ?? 'sua conta'}.`}>
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        {erro && <Alerta tipo="erro">{erro}</Alerta>}
        <CampoSenha
          rotulo="Nova senha"
          autoComplete="new-password"
          autoFocus
          mostrarForca
          valorAtual={senhaDigitada}
          ajuda="Pelo menos 8 caracteres, com letras e números."
          erro={formState.errors.senha?.message}
          {...register('senha')}
        />
        <CampoSenha rotulo="Confirmar nova senha" autoComplete="new-password" erro={formState.errors.confirmacao?.message} {...register('confirmacao')} />
        <Botao type="submit" tamanho="lg" larguraTotal carregando={formState.isSubmitting}>
          Salvar nova senha
        </Botao>
      </form>
    </LayoutAutenticacao>
  );
}
