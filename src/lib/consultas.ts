/**
 * O Supabase devolve no máximo 1.000 linhas por consulta. Esta função busca
 * página por página até trazer tudo, para listas nunca ficarem incompletas
 * sem ninguém perceber.
 */
const PAGINA = 1000;

interface ConsultaPaginavel<T> {
  range(de: number, ate: number): PromiseLike<{ data: T[] | null; error: unknown }>;
}

export async function buscarTodas<T>(criarConsulta: () => ConsultaPaginavel<T>): Promise<T[]> {
  const todas: T[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await criarConsulta().range(inicio, inicio + PAGINA - 1);
    if (error) throw error;
    const pagina = data ?? [];
    todas.push(...pagina);
    if (pagina.length < PAGINA) return todas;
  }
}
