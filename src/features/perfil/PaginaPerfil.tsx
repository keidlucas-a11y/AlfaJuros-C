import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Check, CreditCard, KeyRound, LogOut, Save, UserCircle } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro, IconeCor, Rotulo } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { dataDoInstante, formatarDataBR } from '@/lib/datas';
import { mensagemDeErro } from '@/lib/erros';
import { useNomeUsuario, useUsuario } from '@/features/auth/sessao';
import { forcaSenha, senhaNova } from '@/features/auth/esquemas';
import { sairDeTodos, SenhaAtualErrada, trocarSenha, usePerfil, useSalvarPerfil, type Perfil } from './api';
import { avatarPorId, AVATARES } from './avatares';
import { DesenhoAvatar } from './AvatarUsuario';

export function PaginaPerfil() {
  const perfil = usePerfil();
  if (perfil.isPending) return <Esqueleto className="h-96 w-full" />;
  if (perfil.isError) return <EstadoErro mensagem={mensagemDeErro(perfil.error)} aoTentarDeNovo={() => perfil.refetch()} />;
  return (
    <>
      <CabecalhoPagina titulo="Meu perfil" descricao="Seu nome, seu avatar e a segurança da conta." />
      <div className="grid gap-5 lg:grid-cols-[1fr_360px] lg:items-start">
        <div className="flex flex-col gap-5">
          <DadosPerfil perfil={perfil.data} />
          <TrocarSenha />
        </div>
        <Conta />
      </div>
    </>
  );
}

function DadosPerfil({ perfil }: { perfil: Perfil | null }) {
  const nomeAtual = useNomeUsuario();
  const salvar = useSalvarPerfil();
  const avisos = useAvisos();
  const [nome, setNome] = useState(perfil?.nome || nomeAtual);
  const [avatar, setAvatar] = useState<string | null>(perfil?.avatar ?? null);
  const escolhido = avatarPorId(avatar);
  const mudou = nome.trim() !== (perfil?.nome || nomeAtual) || avatar !== (perfil?.avatar ?? null);

  const enviar = async () => {
    try {
      await salvar.mutateAsync({ nome: nome.trim(), avatar });
      avisos.sucesso('Perfil salvo.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  return (
    <Cartao className="surgir flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <DesenhoAvatar avatar={escolhido} nome={nome} tamanho="xl" className="brilho-neon" />
        <div className="min-w-0">
          <p className="truncate text-2xl font-black tracking-tight">{nome.trim() || 'Seu nome'}</p>
          <p className="text-sm text-texto-suave">{escolhido ? escolhido.nome : 'Sem avatar: aparecem suas iniciais'}</p>
        </div>
      </div>

      <CampoTexto rotulo="Seu nome" obrigatorio maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} erro={nome.trim() ? undefined : 'Informe seu nome.'} />

      <div>
        <Rotulo>Escolha seu avatar</Rotulo>
        <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-7" role="radiogroup" aria-label="Avatar">
          <button
            type="button"
            role="radio"
            aria-checked={avatar === null}
            aria-label="Usar minhas iniciais"
            onClick={() => setAvatar(null)}
            className={cn('relative flex aspect-square items-center justify-center rounded-2xl border transition-all hover:-translate-y-0.5', avatar === null ? 'brilho-neon border-marca' : 'border-borda')}
          >
            <DesenhoAvatar avatar={null} nome={nome} tamanho="lg" />
          </button>
          {AVATARES.map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={avatar === a.id}
              aria-label={a.nome}
              title={a.nome}
              onClick={() => setAvatar(a.id)}
              className={cn('relative flex aspect-square items-center justify-center rounded-2xl border transition-all hover:-translate-y-0.5 hover:scale-105', avatar === a.id ? 'brilho-neon border-marca' : 'border-transparent')}
            >
              <DesenhoAvatar avatar={a} nome={nome} tamanho="lg" />
              {avatar === a.id && (
                <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-marca text-sobre-marca">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <Botao icone={<Save className="size-4" />} onClick={enviar} carregando={salvar.isPending} disabled={!mudou || !nome.trim()} className="self-start">
        Salvar perfil
      </Botao>
    </Cartao>
  );
}

const ROTULO_FORCA = ['', 'Fraca', 'Razoável', 'Boa', 'Forte'];

function TrocarSenha() {
  const usuario = useUsuario();
  const avisos = useAvisos();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erroAtual, setErroAtual] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const validacao = senhaNova.safeParse(nova);
  const erroNova = nova && !validacao.success ? validacao.error.issues[0]?.message : undefined;
  const erroConfirmacao = confirmacao && confirmacao !== nova ? 'As senhas não conferem.' : undefined;
  const forca = forcaSenha(nova);
  const valido = atual.length > 0 && validacao.success && confirmacao === nova && nova !== atual;

  const enviar = async () => {
    setErroAtual(null);
    setEnviando(true);
    try {
      await trocarSenha(usuario.email ?? '', atual, nova);
      setAtual('');
      setNova('');
      setConfirmacao('');
      avisos.sucesso('Senha trocada.');
    } catch (e) {
      if (e instanceof SenhaAtualErrada) setErroAtual(e.message);
      else avisos.erro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Cartao className="surgir flex flex-col gap-4" style={{ '--i': 1 } as CSSProperties}>
      <h2 className="flex items-center gap-2 font-black">
        <IconeCor cor="ambar">
          <KeyRound />
        </IconeCor>
        Trocar senha
      </h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoTexto rotulo="Senha atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} erro={erroAtual ?? undefined} />
        <CampoTexto rotulo="Nova senha" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} erro={erroNova} />
        <CampoTexto rotulo="Repita a nova senha" type="password" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} erro={erroConfirmacao} />
      </div>
      {nova && (
        <div className="flex items-center gap-2" aria-live="polite">
          <div className="flex flex-1 gap-1">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={cn('h-1.5 flex-1 rounded-full transition-colors', n <= forca ? (forca >= 3 ? 'bg-marca' : 'bg-alerta') : 'bg-superficie-2')} />
            ))}
          </div>
          <span className="text-xs font-bold text-texto-suave">{ROTULO_FORCA[forca]}</span>
        </div>
      )}
      {nova && atual && nova === atual && <p className="text-xs text-alerta">A nova senha precisa ser diferente da atual.</p>}
      <Botao variante="secundario" icone={<KeyRound className="size-4" />} onClick={enviar} carregando={enviando} disabled={!valido} className="self-start">
        Trocar senha
      </Botao>
    </Cartao>
  );
}

function Conta() {
  const usuario = useUsuario();
  const confirmar = useConfirmar();
  const avisos = useAvisos();
  // Data no fuso de São Paulo (criada às 21h55 do dia 30 não pode virar "dia 1º").
  const criada = usuario.created_at ? dataDoInstante(usuario.created_at) : null;

  const sairTodos = async () => {
    const ok = await confirmar({
      titulo: 'Sair de todos os aparelhos?',
      mensagem: 'Sua conta será desconectada em todos os celulares e computadores, inclusive este. Use se perdeu um aparelho ou acha que alguém entrou na sua conta.',
      confirmar: 'Sair de todos',
      perigoso: true,
    });
    if (!ok) return;
    try {
      await sairDeTodos();
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  return (
    <aside className="flex flex-col gap-4">
      <Cartao className="surgir flex flex-col gap-3 text-sm" style={{ '--i': 2 } as CSSProperties}>
        <h2 className="flex items-center gap-2 font-black">
          <IconeCor cor="ciano">
            <UserCircle />
          </IconeCor>
          Conta
        </h2>
        <dl className="flex flex-col gap-2">
          <div>
            <dt className="text-xs font-bold text-texto-suave">E-mail de acesso</dt>
            <dd className="break-all font-semibold">{usuario.email}</dd>
          </div>
          {criada && (
            <div>
              <dt className="text-xs font-bold text-texto-suave">Conta criada em</dt>
              <dd className="font-semibold">{formatarDataBR(criada)}</dd>
            </div>
          )}
        </dl>
        <Link to="/assinatura" className="inline-flex items-center gap-1.5 self-start text-sm font-bold text-marca hover:underline">
          <CreditCard className="size-4" aria-hidden /> Ver minha assinatura
        </Link>
      </Cartao>
      <Cartao className="surgir flex flex-col gap-3 text-sm" style={{ '--i': 3 } as CSSProperties}>
        <Rotulo>Segurança</Rotulo>
        <p className="text-texto-suave">Perdeu o celular ou desconfia que alguém entrou na sua conta? Desconecte tudo e entre de novo com a sua senha.</p>
        <Botao variante="perigo" icone={<LogOut className="size-4" />} onClick={sairTodos} className="self-start">
          Sair de todos os aparelhos
        </Botao>
      </Cartao>
    </aside>
  );
}
