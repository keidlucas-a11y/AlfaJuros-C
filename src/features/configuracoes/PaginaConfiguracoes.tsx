import { useState, type ReactNode } from 'react';
import { Building2, Copy, Percent, QrCode, Save, Wallet } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoMascara, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { CabecalhoPagina, Cartao, Esqueleto, EstadoErro } from '@/components/ui/Exibicao';
import { cn } from '@/lib/cn';
import { useAvisos } from '@/components/ui/Feedback';
import { centavos, type Centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraTelefone, parsePercentualBR, percentualParaCampo, somenteDigitos } from '@/lib/formatacao';
import { gerarPixCopiaECola, lerConfigPix, TIPOS_CHAVE_PIX, validarChavePix, type TipoChavePix } from '@/lib/pix';
import { useConfiguracoes, useSalvarConfiguracoes, type Configuracoes } from './api';

/** CPF (11) ou CNPJ (14) com máscara. */
function mascaraDocumento(texto: string): string {
  const d = somenteDigitos(texto).slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}

function Secao({ icone, titulo, descricao, children }: { icone: ReactNode; titulo: string; descricao: string; children: ReactNode }) {
  return (
    <Cartao className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-marca-suave p-2 text-marca-forte">{icone}</span>
        <div>
          <h2 className="font-bold">{titulo}</h2>
          <p className="text-sm text-texto-suave">{descricao}</p>
        </div>
      </div>
      {children}
    </Cartao>
  );
}

export function PaginaConfiguracoes() {
  const consulta = useConfiguracoes();
  if (consulta.isPending) return <Esqueleto className="h-96 w-full" />;
  if (consulta.isError) return <EstadoErro mensagem={mensagemDeErro(consulta.error)} aoTentarDeNovo={() => consulta.refetch()} />;
  if (!consulta.data) return <EstadoErro mensagem="Configurações não encontradas. Saia e entre de novo na conta." />;
  return <Formulario cfg={consulta.data} />;
}

/** Liga/desliga o Caixa na hora (não depende do botão Salvar). */
function OpcaoCaixa({ cfg }: { cfg: Configuracoes }) {
  const salvar = useSalvarConfiguracoes();
  const avisos = useAvisos();
  const ligado = cfg.usar_caixa === true;

  const alternar = async () => {
    try {
      await salvar.mutateAsync({ usar_caixa: !ligado });
      avisos.sucesso(ligado ? 'Caixa desativado. Os lançamentos continuam guardados.' : 'Caixa ativado.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  return (
    <Secao icone={<Wallet className="size-5" />} titulo="Controle de caixa" descricao="Mostra o menu Caixa e o “Saldo em caixa” no Painel. Vem desligado; também dá para ligar pelo botão Caixa do Painel.">
      <div className="flex items-center justify-between gap-4 rounded-2xl bg-superficie-2 p-3">
        <div className="min-w-0 text-sm">
          <p className="font-bold">{ligado ? 'Caixa ativado' : 'Caixa desativado'}</p>
          <p className="text-texto-suave">
            {ligado
              ? 'Você vê o saldo disponível para emprestar e lança entradas e despesas.'
              : 'O menu Caixa e o saldo ficam escondidos. Os lançamentos automáticos continuam guardados: se ativar de novo, está tudo lá.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={ligado}
          aria-label="Usar controle de caixa"
          disabled={salvar.isPending}
          onClick={() => void alternar()}
          className={cn('flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-60', ligado ? 'justify-end bg-marca' : 'justify-start bg-borda')}
        >
          <span className={cn('size-6 rounded-full shadow', ligado ? 'bg-sobre-marca' : 'bg-superficie-solida')} />
        </button>
      </div>
    </Secao>
  );
}

function Formulario({ cfg }: { cfg: Configuracoes }) {
  const salvar = useSalvarConfiguracoes();
  const avisos = useAvisos();
  const pix0 = lerConfigPix(cfg.pix);

  // Empresa
  const [empresaNome, setEmpresaNome] = useState(cfg.empresa_nome);
  const [documento, setDocumento] = useState(mascaraDocumento(cfg.empresa_documento));
  const [telefone, setTelefone] = useState(mascaraTelefone(cfg.empresa_telefone));
  const [email, setEmail] = useState(cfg.empresa_email);
  const [endereco, setEndereco] = useState(cfg.empresa_endereco);
  // PIX
  const [tipoPix, setTipoPix] = useState<TipoChavePix | ''>(pix0.tipo ?? '');
  const [chavePix, setChavePix] = useState(pix0.chave ?? '');
  const [recebedor, setRecebedor] = useState(pix0.nome_recebedor ?? '');
  const [cidade, setCidade] = useState(pix0.cidade ?? '');
  // Padrões
  const [taxa, setTaxa] = useState(percentualParaCampo(Number(cfg.taxa_juros_padrao)));
  const [multaTipo, setMultaTipo] = useState(cfg.multa_tipo_padrao === 'PERCENTUAL' ? 'PERCENTUAL' : 'VALOR');
  const [multaValor, setMultaValor] = useState<Centavos | null>(centavos(Number(cfg.multa_valor_padrao)));
  const [multaPercentual, setMultaPercentual] = useState(percentualParaCampo(Number(cfg.multa_percentual_padrao)));
  const [mesmaTaxaAtraso, setMesmaTaxaAtraso] = useState(cfg.juros_atraso_padrao === null);
  const [jurosAtraso, setJurosAtraso] = useState(cfg.juros_atraso_padrao === null ? '' : percentualParaCampo(Number(cfg.juros_atraso_padrao)));

  const usaPix = chavePix.trim() !== '';
  const erroChave = usaPix ? validarChavePix(tipoPix || undefined, chavePix) : null;
  const nomeRecebedor = recebedor.trim() || empresaNome.trim();
  const erroPix = usaPix && !nomeRecebedor ? 'Informe o nome do recebedor (ou o nome da empresa).' : usaPix && !cidade.trim() ? 'Informe a cidade.' : null;
  const exemplo = usaPix && !erroChave && !erroPix ? gerarPixCopiaECola({ tipo: tipoPix || undefined, chave: chavePix, nome: nomeRecebedor, cidade, valor: 1000, txid: 'TESTE' }) : null;

  const taxaN = parsePercentualBR(taxa);
  const multaPN = parsePercentualBR(multaPercentual);
  const jurosAtrasoN = parsePercentualBR(jurosAtraso);
  const erros = {
    taxa: taxaN === null || taxaN > 1000 ? 'Use de 0 a 1000 (ex.: 35).' : undefined,
    multaPercentual: multaTipo === 'PERCENTUAL' && (multaPN === null || multaPN > 100) ? 'Use de 0 a 100.' : undefined,
    jurosAtraso: !mesmaTaxaAtraso && (jurosAtrasoN === null || jurosAtrasoN > 1000) ? 'Use de 0 a 1000.' : undefined,
    email: email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'E-mail inválido.' : undefined,
  };
  const valido = !Object.values(erros).some(Boolean) && !erroChave && !erroPix;

  const enviar = async () => {
    try {
      await salvar.mutateAsync({
        empresa_nome: empresaNome.trim(),
        empresa_documento: somenteDigitos(documento),
        empresa_telefone: somenteDigitos(telefone),
        empresa_email: email.trim(),
        empresa_endereco: endereco.trim(),
        pix: usaPix ? { tipo: tipoPix, chave: chavePix.trim(), nome_recebedor: recebedor.trim(), cidade: cidade.trim() } : {},
        taxa_juros_padrao: taxaN!,
        multa_tipo_padrao: multaTipo,
        multa_valor_padrao: multaValor ?? 0,
        multa_percentual_padrao: multaPN ?? 0,
        juros_atraso_padrao: mesmaTaxaAtraso ? null : jurosAtrasoN,
      });
      avisos.sucesso('Configurações salvas.');
    } catch (e) {
      avisos.erro(mensagemDeErro(e));
    }
  };

  const copiarExemplo = async () => {
    if (!exemplo) return;
    try {
      await navigator.clipboard.writeText(exemplo);
      avisos.sucesso('PIX de teste (R$ 10,00) copiado. Cole no app do seu banco para conferir o recebedor; não precisa pagar.');
    } catch {
      avisos.erro('Não foi possível copiar.');
    }
  };

  return (
    <>
      <CabecalhoPagina titulo="Configurações" descricao="Dados que aparecem nos recibos e cobranças, e os padrões dos novos contratos." />
      <div className="flex flex-col gap-5">
        <Secao icone={<Building2 className="size-5" />} titulo="Sua empresa" descricao="Aparece no topo dos recibos e no fim das mensagens de cobrança.">
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoTexto rotulo="Nome" placeholder="Ex.: Alfa Empréstimos" maxLength={120} value={empresaNome} onChange={(e) => setEmpresaNome(e.target.value)} />
            <CampoMascara rotulo="CPF ou CNPJ" valor={documento} aoMudar={setDocumento} mascara={mascaraDocumento} />
            <CampoMascara rotulo="Telefone" valor={telefone} aoMudar={setTelefone} mascara={mascaraTelefone} inputMode="tel" />
            <CampoTexto rotulo="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} erro={erros.email} />
            <CampoTexto rotulo="Endereço" maxLength={200} value={endereco} onChange={(e) => setEndereco(e.target.value)} className="sm:col-span-2" />
          </div>
        </Secao>

        <Secao icone={<QrCode className="size-5" />} titulo="PIX para receber" descricao="A chave vai nas cobranças, junto com um PIX copia e cola no valor exato da parcela.">
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoSelecao rotulo="Tipo da chave" vazio="Escolha…" opcoes={TIPOS_CHAVE_PIX} value={tipoPix} onChange={(e) => setTipoPix(e.target.value as TipoChavePix | '')} />
            <CampoTexto rotulo="Chave PIX" value={chavePix} onChange={(e) => setChavePix(e.target.value)} erro={erroChave ?? undefined} />
            <CampoTexto
              rotulo="Nome do recebedor"
              placeholder={empresaNome || 'Como está no banco'}
              maxLength={60}
              value={recebedor}
              onChange={(e) => setRecebedor(e.target.value)}
              ajuda="Vazio = usa o nome da empresa."
            />
            <CampoTexto rotulo="Cidade" placeholder="Ex.: São Paulo" maxLength={40} value={cidade} onChange={(e) => setCidade(e.target.value)} />
          </div>
          {erroPix && <p className="text-sm text-perigo">{erroPix}</p>}
          {exemplo && (
            <div className="flex flex-col gap-2 rounded-2xl bg-superficie-2 p-3 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 break-all text-xs text-texto-suave" aria-label="PIX de teste">
                {exemplo}
              </code>
              <Botao variante="secundario" tamanho="sm" icone={<Copy className="size-4" />} onClick={copiarExemplo}>
                Copiar teste
              </Botao>
            </div>
          )}
        </Secao>

        <Secao icone={<Percent className="size-5" />} titulo="Padrões dos novos contratos" descricao="Já vêm preenchidos ao criar um empréstimo. Mudar aqui não altera contratos existentes.">
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoTexto rotulo="Taxa de juros (%)" inputMode="decimal" value={taxa} onChange={(e) => setTaxa(e.target.value)} erro={erros.taxa} ajuda="Taxa fechada sobre o valor emprestado." />
            <CampoSelecao
              rotulo="Multa diária"
              opcoes={[
                { valor: 'VALOR', rotulo: 'Valor fixo por dia' },
                { valor: 'PERCENTUAL', rotulo: '% do saldo por dia' },
              ]}
              value={multaTipo}
              onChange={(e) => setMultaTipo(e.target.value)}
            />
            {multaTipo === 'PERCENTUAL' ? (
              <CampoTexto rotulo="% por dia" inputMode="decimal" value={multaPercentual} onChange={(e) => setMultaPercentual(e.target.value)} erro={erros.multaPercentual} />
            ) : (
              <CampoMoeda rotulo="Valor por dia" valor={multaValor} aoMudar={setMultaValor} />
            )}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--marca)]" checked={mesmaTaxaAtraso} onChange={(e) => setMesmaTaxaAtraso(e.target.checked)} />
            Juros de atraso iguais à taxa de cada contrato (a cada 30 dias)
          </label>
          {!mesmaTaxaAtraso && (
            <CampoTexto rotulo="Juros de atraso a cada 30 dias (%)" inputMode="decimal" value={jurosAtraso} onChange={(e) => setJurosAtraso(e.target.value)} erro={erros.jurosAtraso} />
          )}
        </Secao>

        <OpcaoCaixa cfg={cfg} />
      </div>

      <div className="pointer-events-none sticky bottom-20 z-10 mt-5 flex justify-end lg:bottom-6">
        <Botao className="pointer-events-auto shadow-lg" tamanho="lg" icone={<Save className="size-4" />} onClick={enviar} carregando={salvar.isPending} disabled={!valido}>
          Salvar configurações
        </Botao>
      </div>
    </>
  );
}
