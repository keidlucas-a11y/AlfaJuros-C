import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { formatarNumeroBR, type Centavos } from '@/lib/dinheiro';
import { centavos } from '@/lib/dinheiro';

const ESTILO_CONTROLE =
  'w-full rounded-xl border border-borda bg-superficie-2 px-3 text-sm text-texto placeholder:text-texto-suave/70 ' +
  'transition-colors focus:border-marca focus:outline-none focus:ring-2 focus:ring-marca/25 ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-perigo aria-[invalid=true]:ring-perigo/20';

interface BaseCampo {
  rotulo: string;
  erro?: string;
  ajuda?: ReactNode;
  obrigatorio?: boolean;
  className?: string;
}

/** Envolve qualquer controle com rótulo, ajuda e mensagem de erro acessíveis. */
export function CampoBase({
  rotulo,
  erro,
  ajuda,
  obrigatorio,
  className,
  children,
}: BaseCampo & { children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const idDescricao = erro || ajuda ? `${id}-desc` : undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-xs font-bold text-texto-suave">
        {rotulo}
        {obrigatorio && (
          <span className="ml-0.5 text-perigo" aria-hidden>
            *
          </span>
        )}
      </label>
      {children({ id, 'aria-invalid': Boolean(erro), 'aria-describedby': idDescricao })}
      {(erro || ajuda) && (
        <p id={idDescricao} className={cn('text-xs', erro ? 'text-perigo' : 'text-texto-suave')} role={erro ? 'alert' : undefined}>
          {erro ?? ajuda}
        </p>
      )}
    </div>
  );
}

export type CampoTextoProps = BaseCampo & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>;

export function CampoTexto({ rotulo, erro, ajuda, obrigatorio, className, ...input }: CampoTextoProps) {
  return (
    <CampoBase rotulo={rotulo} erro={erro} ajuda={ajuda} obrigatorio={obrigatorio} className={className}>
      {(a11y) => <input {...input} {...a11y} required={obrigatorio} className={cn(ESTILO_CONTROLE, 'h-10')} />}
    </CampoBase>
  );
}

export type CampoMascaraProps = Omit<CampoTextoProps, 'onChange' | 'value'> & {
  valor: string;
  aoMudar: (valorMascarado: string) => void;
  mascara: (texto: string) => string;
};

/** Campo com máscara (CPF, telefone, CEP…). */
export function CampoMascara({ valor, aoMudar, mascara, inputMode = 'numeric', ...resto }: CampoMascaraProps) {
  return (
    <CampoTexto {...resto} inputMode={inputMode} value={valor} onChange={(e) => aoMudar(mascara(e.target.value))} />
  );
}

export type CampoMoedaProps = Omit<CampoTextoProps, 'onChange' | 'value' | 'type'> & {
  valor: Centavos | null;
  aoMudar: (valor: Centavos | null) => void;
};

/**
 * Campo de dinheiro: o usuário digita só algarismos e eles entram pelos centavos
 * (digitar 1 5 0 0 5 0 mostra "1.500,50"). O valor exposto é sempre em centavos.
 */
export function CampoMoeda({ valor, aoMudar, ...resto }: CampoMoedaProps) {
  return (
    <CampoBase rotulo={resto.rotulo} erro={resto.erro} ajuda={resto.ajuda} obrigatorio={resto.obrigatorio} className={resto.className}>
      {(a11y) => (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-texto-suave">R$</span>
          <input
            {...a11y}
            name={resto.name}
            disabled={resto.disabled}
            placeholder={resto.placeholder ?? '0,00'}
            required={resto.obrigatorio}
            inputMode="numeric"
            autoComplete="off"
            className={cn(ESTILO_CONTROLE, 'valor h-10 pl-10 text-right')}
            value={valor === null ? '' : formatarNumeroBR(valor)}
            onChange={(e) => {
              const digitos = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);
              aoMudar(digitos === '' ? null : centavos(Number(digitos)));
            }}
            onBlur={resto.onBlur}
          />
        </div>
      )}
    </CampoBase>
  );
}

export type CampoSelecaoProps = BaseCampo &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & {
    opcoes: ReadonlyArray<{ valor: string; rotulo: string }>;
    vazio?: string;
  };

export function CampoSelecao({ rotulo, erro, ajuda, obrigatorio, className, opcoes, vazio, ...select }: CampoSelecaoProps) {
  return (
    <CampoBase rotulo={rotulo} erro={erro} ajuda={ajuda} obrigatorio={obrigatorio} className={className}>
      {(a11y) => (
        <select {...select} {...a11y} required={obrigatorio} className={cn(ESTILO_CONTROLE, 'h-10 pr-8')}>
          {vazio !== undefined && <option value="">{vazio}</option>}
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      )}
    </CampoBase>
  );
}

export type CampoAreaProps = BaseCampo & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>;

export function CampoArea({ rotulo, erro, ajuda, obrigatorio, className, rows = 3, ...area }: CampoAreaProps) {
  return (
    <CampoBase rotulo={rotulo} erro={erro} ajuda={ajuda} obrigatorio={obrigatorio} className={className}>
      {(a11y) => <textarea {...area} {...a11y} rows={rows} required={obrigatorio} className={cn(ESTILO_CONTROLE, 'py-2')} />}
    </CampoBase>
  );
}
