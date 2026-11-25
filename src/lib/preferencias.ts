/**
 * Preferências de interface do usuário (tema, filtros de lista).
 * É o ÚNICO uso permitido do localStorage: dados de negócio vivem só no Supabase.
 */

const PREFIXO = 'alfajuros.';

export function lerPreferencia<T>(chave: string, padrao: T): T {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    return bruto === null ? padrao : (JSON.parse(bruto) as T);
  } catch {
    return padrao;
  }
}

export function gravarPreferencia<T>(chave: string, valor: T): void {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify(valor));
  } catch {
    // Navegação privada ou armazenamento bloqueado: a preferência só não é lembrada.
  }
}

export type Tema = 'claro' | 'escuro';

const ouvintesTema = new Set<() => void>();

/** Muda o tema, grava a preferência e avisa todos os componentes que exibem o tema. */
export function aplicarTema(tema: Tema): void {
  document.documentElement.classList.toggle('dark', tema === 'escuro');
  try {
    localStorage.setItem(`${PREFIXO}tema`, tema);
  } catch {
    // ignora
  }
  ouvintesTema.forEach((ouvinte) => ouvinte());
}

export function assinarTema(ouvinte: () => void): () => void {
  ouvintesTema.add(ouvinte);
  return () => ouvintesTema.delete(ouvinte);
}

/** Tema atual conforme a classe aplicada no <html> (fonte única de verdade). */
export function temaAtual(): Tema {
  return document.documentElement.classList.contains('dark') ? 'escuro' : 'claro';
}
