import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, type Control, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { Botao } from '@/components/ui/Botao';
import { CampoArea, CampoMascara, CampoMoeda, CampoSelecao, CampoTexto } from '@/components/ui/Campo';
import { useAvisos, useConfirmar } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { centavos } from '@/lib/dinheiro';
import { mensagemDeErro } from '@/lib/erros';
import { mascaraCEP, mascaraCPF, mascaraTelefone, somenteDigitos } from '@/lib/formatacao';
import { buscarCEP } from '@/lib/viacep';
import { useSalvarCliente } from './api';
import {
  CLIENTE_VAZIO,
  esquemaCliente,
  ESTADOS_CIVIS,
  GENEROS,
  paraFormulario,
  RISCO_CLIENTE,
  STATUS_CLIENTE,
  UFS,
  type Cliente,
  type FormCliente,
} from './esquema';

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t border-borda pt-5 first:border-0 first:pt-0">
      <legend className="mb-1 text-xs font-bold uppercase tracking-wider text-texto-suave">{titulo}</legend>
      {children}
    </fieldset>
  );
}

const grade = 'grid gap-4 sm:grid-cols-2';

function CampoComMascara({
  control,
  nome,
  rotulo,
  mascara,
  ...resto
}: {
  control: Control<FormCliente>;
  nome: FieldPath<FormCliente>;
  rotulo: string;
  mascara: (t: string) => string;
  ajuda?: ReactNode;
  autoComplete?: string;
  inputMode?: 'numeric' | 'tel';
  aoCompletar?: (valor: string) => void;
}) {
  const { aoCompletar, ...props } = resto;
  return (
    <Controller
      control={control}
      name={nome}
      render={({ field, fieldState }) => (
        <CampoMascara
          rotulo={rotulo}
          valor={String(field.value ?? '')}
          aoMudar={(v) => {
            field.onChange(v);
            aoCompletar?.(v);
          }}
          onBlur={field.onBlur}
          name={field.name}
          mascara={mascara}
          erro={fieldState.error?.message}
          {...props}
        />
      )}
    />
  );
}

/** O cliente tem algo preenchido além do cadastro rápido (nome, CPF, telefone, cidade, PIX, observações)? */
function temDadosExtras(c: Cliente): boolean {
  const textos = [c.rg, c.data_nascimento, c.profissao, c.estado_civil, c.genero, c.nome_mae, c.nome_pai, c.email, c.cep, c.logradouro, c.numero, c.bairro, c.uf, c.banco, c.agencia, c.conta, c.referencia_comercial];
  const outroWhatsapp = !!c.whatsapp && c.whatsapp !== c.telefone;
  const referencias = Array.isArray(c.referencias) && c.referencias.length > 0;
  return textos.some(Boolean) || outroWhatsapp || referencias || !!c.renda_mensal || !!c.limite_credito || c.status !== 'ATIVO';
}

/** Cadastro e edição de cliente (modal). */
export function FormularioCliente({
  aberto,
  aoFechar,
  cliente,
  aoSalvar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  cliente?: Cliente | null;
  aoSalvar?: (salvo: Cliente) => void;
}) {
  // O X e o Esc do modal passam pela mesma checagem de "descartar alterações?".
  const pedirFechamentoRef = useRef<() => void>(aoFechar);
  return (
    <Modal
      aberto={aberto}
      aoFechar={() => pedirFechamentoRef.current()}
      titulo={cliente ? 'Editar cliente' : 'Novo cliente'}
      descricao={cliente ? cliente.nome : 'Só o nome é obrigatório; complete o resto quando puder.'}
      largura="lg"
    >
      <Conteudo cliente={cliente ?? null} aoFechar={aoFechar} aoSalvar={aoSalvar} pedirFechamentoRef={pedirFechamentoRef} />
    </Modal>
  );
}

function Conteudo({
  cliente,
  aoFechar,
  aoSalvar,
  pedirFechamentoRef,
}: {
  cliente: Cliente | null;
  aoFechar: () => void;
  aoSalvar?: (salvo: Cliente) => void;
  pedirFechamentoRef: MutableRefObject<() => void>;
}) {
  const avisos = useAvisos();
  const confirmar = useConfirmar();
  const salvar = useSalvarCliente();
  const [cep, setCep] = useState<{ estado: 'parado' | 'buscando' | 'erro' | 'nao-encontrado'; mensagem?: string }>({ estado: 'parado' });

  const { register, control, handleSubmit, setValue, setFocus, formState } = useForm<FormCliente>({
    resolver: zodResolver(esquemaCliente),
    defaultValues: cliente ? paraFormulario(cliente) : CLIENTE_VAZIO,
  });
  const referencias = useFieldArray({ control, name: 'referencias' });
  const erros = formState.errors;
  // Ler isDirty durante a renderização faz o react-hook-form acompanhar esse estado.
  const alterado = formState.isDirty;
  // Cadastro rápido: só o principal à mostra. Na edição, abre os extras se o cliente já tem algum preenchido.
  const [maisAberto, setMaisAberto] = useState(() => (cliente ? temDadosExtras(cliente) : false));

  const consultarCEP = async (valor: string) => {
    if (somenteDigitos(valor).length !== 8) {
      setCep({ estado: 'parado' });
      return;
    }
    setCep({ estado: 'buscando' });
    try {
      const endereco = await buscarCEP(valor);
      if (!endereco) {
        setCep({ estado: 'nao-encontrado' });
        return;
      }
      const opcoes = { shouldDirty: true, shouldValidate: true };
      setValue('logradouro', endereco.logradouro, opcoes);
      setValue('bairro', endereco.bairro, opcoes);
      setValue('cidade', endereco.cidade, opcoes);
      if ((UFS as readonly string[]).includes(endereco.uf)) setValue('uf', endereco.uf as FormCliente['uf'], opcoes);
      setCep({ estado: 'parado' });
      setFocus('numero');
    } catch (erro) {
      setCep({ estado: 'erro', mensagem: mensagemDeErro(erro) });
    }
  };

  const fechar = async () => {
    if (alterado && !(await confirmar({ titulo: 'Descartar alterações?', mensagem: 'O que você digitou não será salvo.', confirmar: 'Descartar', perigoso: true }))) {
      return;
    }
    aoFechar();
  };

  useEffect(() => {
    pedirFechamentoRef.current = () => void fechar();
    return () => {
      pedirFechamentoRef.current = aoFechar;
    };
  });

  const enviar = handleSubmit(async (dados) => {
    try {
      const salvo = await salvar.mutateAsync({ id: cliente?.id, dados });
      avisos.sucesso(cliente ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      aoSalvar?.(salvo);
      aoFechar();
    } catch (erro) {
      avisos.erro(mensagemDeErro(erro));
    }
  }, () => setMaisAberto(true));

  const ajudaCEP =
    cep.estado === 'buscando'
      ? 'Buscando endereço…'
      : cep.estado === 'nao-encontrado'
        ? 'CEP não encontrado. Preencha o endereço.'
        : cep.estado === 'erro'
          ? cep.mensagem
          : 'O endereço é preenchido pelo CEP.';

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-6">
      <Secao titulo="Principal">
        <CampoTexto rotulo="Nome completo" obrigatorio autoComplete="off" autoFocus erro={erros.nome?.message} {...register('nome')} />
        <div className={grade}>
          <CampoComMascara control={control} nome="cpf" rotulo="CPF" mascara={mascaraCPF} inputMode="numeric" />
          <CampoComMascara control={control} nome="telefone" rotulo="Telefone" mascara={mascaraTelefone} inputMode="tel" ajuda="Também usado no WhatsApp." />
          <CampoTexto rotulo="Cidade" erro={erros.cidade?.message} {...register('cidade')} />
          <CampoTexto rotulo="Chave PIX" erro={erros.chave_pix?.message} {...register('chave_pix')} />
        </div>
        <CampoArea rotulo="Observações" rows={2} erro={erros.observacoes?.message} {...register('observacoes')} />
      </Secao>

      <button
        type="button"
        onClick={() => setMaisAberto((v) => !v)}
        aria-expanded={maisAberto}
        className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-borda px-4 py-3 text-sm font-bold text-texto-suave transition-colors hover:border-marca/50 hover:text-marca"
      >
        <span>{maisAberto ? 'Esconder informações extras' : 'Mais informações (opcional)'}</span>
        <span className="text-xs font-medium">{maisAberto ? '▲' : 'RG, endereço, renda, limite, referências… ▼'}</span>
      </button>

      {maisAberto && (
      <>
      <Secao titulo="Dados pessoais">
        <div className={grade}>
          <CampoTexto rotulo="RG" erro={erros.rg?.message} {...register('rg')} />
          <CampoTexto rotulo="Data de nascimento" type="date" erro={erros.data_nascimento?.message} {...register('data_nascimento')} />
          <CampoTexto rotulo="Profissão" erro={erros.profissao?.message} {...register('profissao')} />
          <CampoSelecao rotulo="Estado civil" vazio="—" opcoes={ESTADOS_CIVIS.map((e) => ({ valor: e, rotulo: e }))} {...register('estado_civil')} />
          <CampoSelecao rotulo="Gênero" vazio="—" opcoes={GENEROS.map((g) => ({ valor: g, rotulo: g }))} {...register('genero')} />
          <CampoTexto rotulo="Nome da mãe" erro={erros.nome_mae?.message} {...register('nome_mae')} />
          <CampoTexto rotulo="Nome do pai" erro={erros.nome_pai?.message} {...register('nome_pai')} />
        </div>
      </Secao>

      <Secao titulo="Contato">
        <div className={grade}>
          <CampoComMascara control={control} nome="whatsapp" rotulo="WhatsApp (se for outro número)" mascara={mascaraTelefone} inputMode="tel" ajuda="Se ficar vazio, usamos o telefone." />
        </div>
        <CampoTexto rotulo="E-mail" type="email" inputMode="email" erro={erros.email?.message} {...register('email')} />
      </Secao>

      <Secao titulo="Endereço">
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <CampoComMascara control={control} nome="cep" rotulo="CEP" mascara={mascaraCEP} inputMode="numeric" ajuda={ajudaCEP} aoCompletar={consultarCEP} />
          <CampoTexto rotulo="Rua" erro={erros.logradouro?.message} {...register('logradouro')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[120px_1fr_1fr]">
          <CampoTexto rotulo="Número" erro={erros.numero?.message} {...register('numero')} />
          <CampoTexto rotulo="Complemento" erro={erros.complemento?.message} {...register('complemento')} />
          <CampoTexto rotulo="Bairro" erro={erros.bairro?.message} {...register('bairro')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[120px]">
          <CampoSelecao rotulo="UF" vazio="—" opcoes={UFS.map((u) => ({ valor: u, rotulo: u }))} {...register('uf')} />
        </div>
      </Secao>

      <Secao titulo="Financeiro">
        <div className={grade}>
          <Controller
            control={control}
            name="renda_mensal"
            render={({ field }) => (
              <CampoMoeda rotulo="Renda mensal" valor={field.value ? centavos(field.value) : null} aoMudar={(v) => field.onChange(v ?? 0)} onBlur={field.onBlur} />
            )}
          />
          <Controller
            control={control}
            name="limite_credito"
            render={({ field }) => (
              <CampoMoeda
                rotulo="Limite de crédito"
                ajuda="Avisamos ao emprestar acima dele."
                valor={field.value ? centavos(field.value) : null}
                aoMudar={(v) => field.onChange(v ?? 0)}
                onBlur={field.onBlur}
              />
            )}
          />
          <CampoTexto
            rotulo="Score interno (0 a 1000)"
            type="number"
            inputMode="numeric"
            min={0}
            max={1000}
            erro={erros.score?.message}
            {...register('score', { valueAsNumber: true })}
          />
          <CampoSelecao rotulo="Risco" opcoes={Object.entries(RISCO_CLIENTE).map(([valor, rotulo]) => ({ valor, rotulo }))} {...register('risco')} />
          <CampoTexto rotulo="Banco" erro={erros.banco?.message} {...register('banco')} />
          <CampoTexto rotulo="Agência" erro={erros.agencia?.message} {...register('agencia')} />
          <CampoTexto rotulo="Conta" erro={erros.conta?.message} {...register('conta')} />
        </div>
      </Secao>

      <Secao titulo="Referências">
        {referencias.fields.length === 0 && <p className="text-sm text-texto-suave">Nenhuma referência pessoal.</p>}
        {referencias.fields.map((campo, i) => (
          <div key={campo.id} className="grid items-start gap-3 rounded-2xl border border-borda p-3 sm:grid-cols-[1fr_140px_170px_auto]">
            <CampoTexto rotulo="Nome" erro={erros.referencias?.[i]?.nome?.message} {...register(`referencias.${i}.nome`)} />
            <CampoTexto rotulo="Parentesco" {...register(`referencias.${i}.parentesco`)} />
            <Controller
              control={control}
              name={`referencias.${i}.telefone`}
              render={({ field, fieldState }) => (
                <CampoMascara
                  rotulo="Telefone"
                  valor={field.value}
                  aoMudar={field.onChange}
                  onBlur={field.onBlur}
                  mascara={mascaraTelefone}
                  inputMode="tel"
                  erro={fieldState.error?.message}
                />
              )}
            />
            <Botao variante="fantasma" className="sm:mt-7" aria-label={`Remover referência ${i + 1}`} onClick={() => referencias.remove(i)} icone={<Trash2 className="size-4" />} />
          </div>
        ))}
        {referencias.fields.length < 10 && (
          <div>
            <Botao variante="secundario" tamanho="sm" icone={<Plus className="size-4" />} onClick={() => referencias.append({ nome: '', parentesco: '', telefone: '' })}>
              Adicionar referência
            </Botao>
          </div>
        )}
        <CampoTexto rotulo="Referência comercial" erro={erros.referencia_comercial?.message} {...register('referencia_comercial')} />
      </Secao>

      <Secao titulo="Situação">
        <CampoSelecao
          rotulo="Status"
          ajuda="Bloqueado: não pode receber novos empréstimos."
          opcoes={Object.entries(STATUS_CLIENTE).map(([valor, rotulo]) => ({ valor, rotulo }))}
          {...register('status')}
        />
      </Secao>
      </>
      )}

      <div className="sticky bottom-0 -mx-5 -mb-4 flex flex-col-reverse gap-2 border-t border-borda bg-superficie px-5 py-4 sm:flex-row sm:justify-end">
        <Botao variante="secundario" onClick={fechar} disabled={formState.isSubmitting}>
          Cancelar
        </Botao>
        <Botao type="submit" carregando={formState.isSubmitting}>
          {cliente ? 'Salvar alterações' : 'Cadastrar cliente'}
        </Botao>
      </div>
    </form>
  );
}
