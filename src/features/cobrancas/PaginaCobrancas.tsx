import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, CalendarDays, MessageCircle, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, EsqueletoLista, EstadoErro, EstadoVazio, Etiqueta, Indicador, Valor, ValorAnimado } from '@/components/ui/Exibicao';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/cn';
import { dataDoInstante, formatarDataBR, formatarDataHoraBR, hoje, paraDataISO } from '@/lib/datas';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { gravarPreferencia, lerPreferencia } from '@/lib/preferencias';
import { useConfiguracoes } from '@/features/configuracoes/api';
import { useResumosEmprestimos } from '@/features/emprestimos/api';
import { useDesativarModelo, useModelos, useParcelasAbertas, useRegistrosCobranca, useSalvarModelo, type RegistroCobranca } from './api';
import { ModalCobrar } from './ModalCobrar';
import {
  DIAS_PROXIMOS,
  filtrarFila,
  montarFila,
  ROTULO_CANAL,
  ROTULO_CATEGORIA,
  VARIAVEIS,
  type CategoriaModelo,
  type FiltroCobranca,
  type ItemCobranca,
  type Modelo,
} from './mensagens';

type Aba = 'FILA' | 'HISTORICO' | 'MODELOS';

const FILTROS: { valor: FiltroCobranca; rotulo: string }[] = [
  { valor: 'ATRASADAS', rotulo: 'Atrasadas' },
  { valor: 'HOJE', rotulo: 'Vencem hoje' },
  { valor: 'PROXIMOS', rotulo: `Próximos ${DIAS_PROXIMOS} dias` },
  { valor: 'TODAS', rotulo: 'Todas em aberto' },
];

function Abas<T extends string>({ valor, opcoes, aoMudar, rotulo }: { valor: T; opcoes: { valor: T; rotulo: string }[]; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-superficie-2 p-1" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={cn(
            'whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
            valor === o.valor ? 'bg-marca text-sobre-marca shadow-[0_0_16px_-6px_rgb(var(--neon)/0.8)]' : 'text-texto-suave hover:text-texto',
          )}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

export function PaginaCobrancas() {
  const [aba, setAba] = useState<Aba>('FILA');
  return (
    <>
      <CabecalhoPagina titulo="Cobranças" descricao="Quem cobrar hoje, com a mensagem pronta para o WhatsApp." />
      <div className="mb-5">
        <Abas
          rotulo="Seções de cobrança"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: 'FILA', rotulo: 'Quem cobrar' },
            { valor: 'HISTORICO', rotulo: 'Histórico' },
            { valor: 'MODELOS', rotulo: 'Modelos de mensagem' },
          ]}
        />
      </div>
      {aba === 'FILA' && <Fila />}
      {aba === 'HISTORICO' && <Historico />}
      {aba === 'MODELOS' && <Modelos />}
    </>
  );
}

// ---------------------------------------------------------------------------

function Fila() {
  const parcelas = useParcelasAbertas();
  const contratos = useResumosEmprestimos();
  const registros = useRegistrosCobranca();
  const modelos = useModelos();
  const cfg = useConfiguracoes();
  const [filtro, setFiltroEstado] = useState<FiltroCobranca>(() => lerPreferencia<FiltroCobranca>('cobrancas.filtro', 'ATRASADAS'));
  const setFiltro = (f: FiltroCobranca) => {
    setFiltroEstado(f);
    gravarPreferencia('cobrancas.filtro', f);
  };
  const [busca, setBusca] = useState('');
  const buscaAdiada = useDeferredValue(busca);
  const [cobrando, setCobrando] = useState<ItemCobranca | null>(null);
  const dataHoje = hoje();

  const fila = useMemo(() => montarFila(parcelas.data ?? [], contratos.data ?? [], dataHoje), [parcelas.data, contratos.data, dataHoje]);
  const lista = useMemo(() => filtrarFila(fila, filtro, buscaAdiada), [fila, filtro, buscaAdiada]);
  const ultimo = useMemo(() => {
    const m = new Map<string, RegistroCobranca>();
    for (const r of registros.data ?? []) if (r.parcela_id && !m.has(r.parcela_id)) m.set(r.parcela_id, r);
    return m;
  }, [registros.data]);
  const totais = useMemo(() => {
    const soma = (f: FiltroCobranca) => {
      const itens = filtrarFila(fila, f, '');
      return { qtd: itens.length, valor: itens.reduce((s, i) => s + i.parcela.total_devido, 0) };
    };
    return { ATRASADAS: soma('ATRASADAS'), HOJE: soma('HOJE'), PROXIMOS: soma('PROXIMOS'), TODAS: soma('TODAS') };
  }, [fila]);

  const carregando = parcelas.isPending || contratos.isPending;
  const erro = parcelas.error ?? contratos.error;

  return (
    <>
      <div className="cascata mb-5 grid gap-3 sm:grid-cols-3">
        {(['ATRASADAS', 'HOJE', 'PROXIMOS'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFiltro(f)} className="text-left">
            <Indicador
              rotulo={FILTROS.find((x) => x.valor === f)!.rotulo}
              cor={f === 'ATRASADAS' ? 'rosa' : f === 'HOJE' ? 'ambar' : 'ciano'}
              icone={f === 'ATRASADAS' ? <AlertTriangle /> : f === 'HOJE' ? <CalendarClock /> : <CalendarDays />}
              destaque={f === 'ATRASADAS' && totais.ATRASADAS.qtd > 0 ? 'perigo' : undefined}
              valor={<ValorAnimado centavos={centavos(totais[f].valor)} />}
              detalhe={totais[f].qtd === 1 ? '1 parcela' : `${totais[f].qtd} parcelas`}
              className={cn(filtro === f && 'brilho-neon border-marca/50')}
            />
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-texto-suave" aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por cliente ou nº do contrato"
            aria-label="Buscar cobranças"
            className="h-10 w-full rounded-xl border border-borda bg-superficie pl-9 pr-3 text-sm focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25"
          />
        </div>
        <Abas rotulo="Filtrar cobranças" valor={filtro} aoMudar={setFiltro} opcoes={FILTROS.map((f) => ({ ...f, rotulo: `${f.rotulo} (${totais[f.valor].qtd})` }))} />
      </div>

      {carregando ? (
        <EsqueletoLista />
      ) : erro ? (
        <EstadoErro mensagem={mensagemDeErro(erro)} aoTentarDeNovo={() => void Promise.all([parcelas.refetch(), contratos.refetch()])} />
      ) : lista.length === 0 ? (
        <EstadoVazio
          titulo={filtro === 'ATRASADAS' ? 'Nenhuma parcela atrasada' : 'Nada para cobrar aqui'}
          descricao={filtro === 'ATRASADAS' ? 'Tudo em dia. Confira as que vencem hoje e nos próximos dias.' : 'Escolha outro filtro ou confira a busca.'}
        />
      ) : (
        <ul className="cascata flex flex-col gap-2" aria-label="Parcelas para cobrar">
          {lista.map((item) => {
            const { parcela: p, contrato: c } = item;
            const reg = ultimo.get(p.id);
            const promessa = paraDataISO(reg?.promessa_pagamento);
            return (
              <li key={p.id}>
                <Cartao className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/emprestimos/${c.id}`} className="truncate font-semibold hover:underline">
                        {c.cliente_nome}
                      </Link>
                      {item.diasParaVencer < 0 ? (
                        <Etiqueta tom="perigo">{p.dias_atraso === 1 ? '1 dia de atraso' : `${p.dias_atraso} dias de atraso`}</Etiqueta>
                      ) : item.diasParaVencer === 0 ? (
                        <Etiqueta tom="alerta">Vence hoje</Etiqueta>
                      ) : (
                        <Etiqueta tom="neutro">{item.diasParaVencer === 1 ? 'Vence amanhã' : `Vence em ${item.diasParaVencer} dias`}</Etiqueta>
                      )}
                      {promessa && promessa >= dataHoje && <Etiqueta tom="marca">Prometeu para {formatarDataBR(promessa)}</Etiqueta>}
                    </div>
                    <p className="text-xs text-texto-suave">
                      {c.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº {c.numero} · parcela {p.numero}/{c.quantidade_parcelas} · vence {formatarDataBR(paraDataISO(p.vencimento)!)}
                      {reg && (
                        <>
                          {' '}
                          · último contato {formatarDataBR(dataDoInstante(reg.criado_em))} ({ROTULO_CANAL[reg.canal] ?? reg.canal})
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-right">
                      <Valor centavos={centavos(p.total_devido)} forte />
                      {p.multa + p.juros_atraso > 0 && (
                        <p className="text-xs text-texto-suave">
                          parcela <Valor centavos={centavos(p.saldo)} />
                        </p>
                      )}
                    </div>
                    <Botao tamanho="sm" icone={<MessageCircle className="size-4" />} onClick={() => setCobrando(item)} disabled={!modelos.data}>
                      Cobrar
                    </Botao>
                  </div>
                </Cartao>
              </li>
            );
          })}
        </ul>
      )}

      <ModalCobrar item={cobrando} modelos={modelos.data ?? []} cfg={cfg.data ?? null} aoFechar={() => setCobrando(null)} />
    </>
  );
}

// ---------------------------------------------------------------------------

function Historico() {
  const registros = useRegistrosCobranca();
  const contratos = useResumosEmprestimos();
  const porId = useMemo(() => new Map((contratos.data ?? []).map((c) => [c.id, c])), [contratos.data]);

  if (registros.isPending) return <EsqueletoLista />;
  if (registros.isError) return <EstadoErro mensagem={mensagemDeErro(registros.error)} aoTentarDeNovo={() => registros.refetch()} />;
  if (registros.data.length === 0) return <EstadoVazio titulo="Nenhuma cobrança registrada" descricao="Cada mensagem enviada ou contato registrado aparece aqui." />;

  return (
    <ul className="cascata flex flex-col gap-2" aria-label="Histórico de cobranças">
      {registros.data.map((r) => {
        const c = r.emprestimo_id ? porId.get(r.emprestimo_id) : undefined;
        const promessa = paraDataISO(r.promessa_pagamento);
        return (
          <li key={r.id}>
            <Cartao className="flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {c ? (
                    <Link to={`/emprestimos/${c.id}`} className="hover:underline">
                      {c.cliente_nome} · {c.tipo === 'ACORDO' ? 'Acordo' : 'Contrato'} nº {c.numero}
                    </Link>
                  ) : (
                    'Contrato removido'
                  )}
                </span>
                <span className="text-xs text-texto-suave">
                  {formatarDataHoraBR(r.criado_em)} · {ROTULO_CANAL[r.canal] ?? r.canal}
                </span>
              </div>
              <p className="text-texto-suave">
                {r.total_devido !== null && (
                  <>
                    Devia <Valor centavos={centavos(r.total_devido)} />
                    {r.dias_atraso ? ` com ${r.dias_atraso} dias de atraso` : ''}.
                  </>
                )}
                {promessa && <> Prometeu pagar em {formatarDataBR(promessa)}.</>}
                {r.resultado && <> {r.resultado}</>}
              </p>
            </Cartao>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------

const CATEGORIAS = Object.entries(ROTULO_CATEGORIA).map(([valor, rotulo]) => ({ valor, rotulo }));

function Modelos() {
  const modelos = useModelos();
  const desativar = useDesativarModelo();
  const confirmar = useConfirmar();
  const avisos = useAvisos();
  const [editando, setEditando] = useState<Modelo | null>(null);

  const remover = async (m: Modelo) => {
    const ok = await confirmar({
      titulo: 'Remover modelo?',
      mensagem: `"${m.nome}" sai da lista. Se for o único da categoria, volta a valer o modelo pronto do sistema.`,
      confirmar: 'Remover',
      perigoso: true,
    });
    if (!ok) return;
    try {
      await desativar.mutateAsync(m.id);
      avisos.sucesso('Modelo removido.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  if (modelos.isPending) return <EsqueletoLista />;
  if (modelos.isError) return <EstadoErro mensagem={mensagemDeErro(modelos.error)} aoTentarDeNovo={() => modelos.refetch()} />;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Botao icone={<Plus className="size-4" />} onClick={() => setEditando({ id: '', nome: '', categoria: 'PERSONALIZADO', mensagem: '' })}>
          Novo modelo
        </Botao>
      </div>
      <ul className="grid gap-3 md:grid-cols-2" aria-label="Modelos de mensagem">
        {modelos.data.map((m) => (
          <li key={m.id}>
            <Cartao className="flex h-full flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{m.nome}</p>
                  <p className="text-xs text-texto-suave">
                    {ROTULO_CATEGORIA[m.categoria]}
                    {m.padrao && ' · modelo pronto'}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Botao variante="fantasma" tamanho="sm" aria-label={`Editar ${m.nome}`} icone={<Pencil className="size-4" />} onClick={() => setEditando(m)} />
                  {!m.padrao && <Botao variante="fantasma" tamanho="sm" aria-label={`Remover ${m.nome}`} icone={<Trash2 className="size-4" />} onClick={() => remover(m)} />}
                </div>
              </div>
              <p className="whitespace-pre-line rounded-xl bg-superficie-2 p-3 text-sm text-texto-suave">{m.mensagem}</p>
            </Cartao>
          </li>
        ))}
      </ul>
      <ModalModelo modelo={editando} aoFechar={() => setEditando(null)} />
    </>
  );
}

function ModalModelo({ modelo, aoFechar }: { modelo: Modelo | null; aoFechar: () => void }) {
  return (
    <Modal aberto={modelo !== null} aoFechar={aoFechar} titulo={modelo?.id && !modelo.padrao ? 'Editar modelo' : 'Novo modelo'} largura="md">
      {modelo && <FormularioModelo key={modelo.id || 'novo'} modelo={modelo} aoFechar={aoFechar} />}
    </Modal>
  );
}

function FormularioModelo({ modelo, aoFechar }: { modelo: Modelo; aoFechar: () => void }) {
  const salvar = useSalvarModelo();
  const avisos = useAvisos();
  const [nome, setNome] = useState(modelo.nome);
  const [categoria, setCategoria] = useState<CategoriaModelo>(modelo.categoria);
  const [mensagem, setMensagem] = useState(modelo.mensagem);
  const valido = nome.trim().length > 0 && mensagem.trim().length > 0;

  const inserir = (tag: string) => setMensagem((m) => `${m}${m && !m.endsWith(' ') && !m.endsWith('\n') ? ' ' : ''}${tag}`);

  const enviar = async () => {
    try {
      await salvar.mutateAsync({ ...modelo, nome, categoria, mensagem });
      avisos.sucesso('Modelo salvo.');
      aoFechar();
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {modelo.padrao && <p className="rounded-xl bg-marca-suave px-3 py-2 text-sm text-marca-forte">Ao salvar, sua versão passa a valer no lugar do modelo pronto.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto rotulo="Nome" obrigatorio maxLength={100} value={nome} onChange={(e) => setNome(e.target.value)} />
        <CampoSelecao rotulo="Quando usar" opcoes={CATEGORIAS} value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaModelo)} />
      </div>
      <CampoArea rotulo="Mensagem" obrigatorio rows={8} maxLength={4000} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
      <div>
        <p className="mb-2 text-xs font-semibold text-texto-suave">Inserir variável</p>
        <div className="flex flex-wrap gap-1.5">
          {VARIAVEIS.map((v) => (
            <button key={v.tag} type="button" onClick={() => inserir(v.tag)} className="rounded-full border border-borda px-2.5 py-0.5 text-xs hover:bg-superficie-2">
              {v.rotulo}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-borda pt-4 sm:flex-row sm:justify-end">
        <Botao variante="secundario" onClick={aoFechar} disabled={salvar.isPending}>
          Cancelar
        </Botao>
        <Botao onClick={enviar} carregando={salvar.isPending} disabled={!valido}>
          Salvar modelo
        </Botao>
      </div>
    </div>
  );
}
