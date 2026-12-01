import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Pencil, Phone, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { Cartao, Esqueleto, EstadoErro, EstadoVazio, Etiqueta, Valor } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { formatarDataBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraCEP, mascaraCPF, mascaraTelefone, telefoneParaWhatsApp } from '@/lib/formatacao';
import { iniciais } from '@/lib/texto';
import { useCliente, useExcluirCliente } from './api';
import { enderecoResumido, RISCO_CLIENTE, STATUS_CLIENTE, type Cliente } from './esquema';
import { FinanceiroCliente } from './FinanceiroCliente';
import { FormularioCliente } from './FormularioCliente';
import { TOM_RISCO, TOM_STATUS } from './PaginaClientes';

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  const vazio = children === null || children === undefined || children === '';
  return (
    <div className="min-w-0">
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className="mt-0.5 break-words text-sm">{vazio ? <span className="text-texto-suave">—</span> : children}</dd>
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Cartao>
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-texto-suave">{titulo}</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</dl>
    </Cartao>
  );
}

function idade(nascimento: string | null): string | null {
  const data = paraDataISO(nascimento);
  if (!data) return null;
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const [ha, hm, hd] = hoje().split('-').map(Number) as [number, number, number];
  let anos = ha - a;
  if (hm < m || (hm === m && hd < d)) anos--;
  return `${formatarDataBR(data)} (${anos} anos)`;
}

export function PaginaCliente() {
  const { id = '' } = useParams();
  const consulta = useCliente(id);

  if (consulta.isPending) {
    return (
      <div className="flex flex-col gap-4" role="status" aria-label="Carregando cliente">
        <Esqueleto className="h-10 w-64" />
        <Esqueleto className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />;
  if (!consulta.data) {
    return (
      <EstadoVazio
        titulo="Cliente não encontrado"
        descricao="Ele pode ter sido excluído."
        acao={
          <Link to="/clientes" className="text-sm font-semibold text-marca hover:underline">
            Voltar para clientes
          </Link>
        }
      />
    );
  }
  return <FichaCliente cliente={consulta.data} />;
}

function FichaCliente({ cliente: c }: { cliente: Cliente }) {
  const navegar = useNavigate();
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const excluir = useExcluirCliente();
  const [editando, setEditando] = useState(false);

  const whatsapp = telefoneParaWhatsApp(c.whatsapp ?? c.telefone ?? '');
  const referencias = Array.isArray(c.referencias) ? (c.referencias as { nome?: string; parentesco?: string; telefone?: string }[]) : [];

  const pedirExclusao = async () => {
    const ok = await confirmar({
      titulo: 'Excluir cliente?',
      mensagem: (
        <>
          <strong>{c.nome}</strong> será excluído de vez. Clientes com empréstimos não podem ser excluídos: nesse caso, marque como inativo.
        </>
      ),
      confirmar: 'Excluir',
      perigoso: true,
    });
    if (!ok) return;
    try {
      await excluir.mutateAsync(c.id);
      avisos.sucesso('Cliente excluído.');
      navegar('/clientes', { replace: true });
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  };

  return (
    <>
      <Link to="/clientes" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-texto-suave hover:text-texto">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>

      <div className="vidro borda-viva relative mb-5 flex flex-col gap-4 overflow-hidden rounded-2xl border border-marca/25 bg-gradient-to-br from-superficie via-superficie to-marca/10 p-5 shadow-cartao sm:flex-row sm:items-center sm:justify-between">
        <div className="pointer-events-none absolute -right-16 -top-16 size-52 rounded-full bg-marca/15 blur-3xl" aria-hidden />
        <div className="relative flex items-center gap-4">
          <span className="brilho-neon flex size-16 shrink-0 items-center justify-center rounded-2xl border border-marca/40 bg-marca/10 text-xl font-black text-marca" aria-hidden>
            {iniciais(c.nome)}
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight">{c.nome}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Etiqueta tom={TOM_STATUS[c.status as keyof typeof TOM_STATUS]}>{STATUS_CLIENTE[c.status as keyof typeof STATUS_CLIENTE]}</Etiqueta>
              <Etiqueta tom={TOM_RISCO[c.risco as keyof typeof TOM_RISCO]}>Risco {RISCO_CLIENTE[c.risco as keyof typeof RISCO_CLIENTE].toLowerCase()}</Etiqueta>
              <span className="text-xs text-texto-suave">Score {c.score}</span>
            </div>
          </div>
        </div>
        <div className="relative flex flex-wrap gap-2">
          {whatsapp && (
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 text-sm font-semibold text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
            >
              <MessageCircle className="size-4" aria-hidden /> WhatsApp
            </a>
          )}
          <Botao variante="secundario" icone={<Pencil className="size-4" />} onClick={() => setEditando(true)}>
            Editar
          </Botao>
          <Botao variante="fantasma" icone={<Trash2 className="size-4" />} carregando={excluir.isPending} onClick={pedirExclusao} aria-label="Excluir cliente" />
        </div>
      </div>

      <FinanceiroCliente cliente={c} />

      <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-texto-suave">Cadastro</h2>

      <div className="grid gap-4 lg:grid-cols-2">
        <Bloco titulo="Contato">
          <Dado rotulo="Telefone">
            {c.telefone && (
              <a href={`tel:+55${c.telefone}`} className="inline-flex items-center gap-1 hover:underline">
                <Phone className="size-3.5" aria-hidden /> {mascaraTelefone(c.telefone)}
              </a>
            )}
          </Dado>
          <Dado rotulo="WhatsApp">{c.whatsapp ? mascaraTelefone(c.whatsapp) : c.telefone ? 'Mesmo do telefone' : null}</Dado>
          <div className="col-span-2">
            <Dado rotulo="E-mail">{c.email}</Dado>
          </div>
        </Bloco>

        <Bloco titulo="Endereço">
          <div className="col-span-2">
            <Dado rotulo="Endereço">{enderecoResumido(c)}</Dado>
          </div>
          <Dado rotulo="CEP">{c.cep ? mascaraCEP(c.cep) : null}</Dado>
        </Bloco>

        <Bloco titulo="Dados pessoais">
          <Dado rotulo="CPF">{c.cpf ? <span className="valor">{mascaraCPF(c.cpf)}</span> : null}</Dado>
          <Dado rotulo="RG">{c.rg}</Dado>
          <Dado rotulo="Nascimento">{idade(c.data_nascimento)}</Dado>
          <Dado rotulo="Estado civil">{c.estado_civil}</Dado>
          <Dado rotulo="Profissão">{c.profissao}</Dado>
          <Dado rotulo="Gênero">{c.genero}</Dado>
          <Dado rotulo="Mãe">{c.nome_mae}</Dado>
          <Dado rotulo="Pai">{c.nome_pai}</Dado>
        </Bloco>

        <Bloco titulo="Financeiro">
          <Dado rotulo="Renda mensal">{c.renda_mensal ? <Valor centavos={centavos(c.renda_mensal)} /> : null}</Dado>
          <Dado rotulo="Limite de crédito">{c.limite_credito ? <Valor centavos={centavos(c.limite_credito)} /> : null}</Dado>
          <Dado rotulo="Chave PIX">{c.chave_pix}</Dado>
          <Dado rotulo="Banco">{[c.banco, c.agencia && `ag. ${c.agencia}`, c.conta && `cc ${c.conta}`].filter(Boolean).join(' · ')}</Dado>
        </Bloco>

        {(referencias.length > 0 || c.referencia_comercial) && (
          <Bloco titulo="Referências">
            {referencias.map((r, i) => (
              <div key={i} className="col-span-2 sm:col-span-1">
                <Dado rotulo={r.parentesco || 'Referência'}>
                  {r.nome}
                  {r.telefone && <span className="block text-texto-suave">{mascaraTelefone(r.telefone)}</span>}
                </Dado>
              </div>
            ))}
            {c.referencia_comercial && (
              <div className="col-span-2">
                <Dado rotulo="Comercial">{c.referencia_comercial}</Dado>
              </div>
            )}
          </Bloco>
        )}

        {c.observacoes && (
          <Cartao>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-texto-suave">Observações</h2>
            <p className="whitespace-pre-wrap text-sm">{c.observacoes}</p>
          </Cartao>
        )}
      </div>

      <p className="mt-6 text-xs text-texto-suave">Cadastrado em {formatarDataBR(paraDataISO(c.criado_em)!)}</p>

      <FormularioCliente aberto={editando} aoFechar={() => setEditando(false)} cliente={c} />
    </>
  );
}
