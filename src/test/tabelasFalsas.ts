/**
 * Mini banco em memória que imita o encadeamento do supabase-js
 * (from().select().eq().order().single()...) para testes de tela.
 * Só cobre o que as telas usam; regras de verdade são testadas no PGlite.
 */

type Linha = Record<string, unknown>;
type Resultado = { data: unknown; error: unknown; count?: number | null };

export class TabelasFalsas {
  dados = new Map<string, Linha[]>();
  /** Erro a devolver na próxima operação (ex.: CPF duplicado). */
  proximoErro: unknown = null;
  /** Registro das operações feitas, para os testes conferirem. */
  historico: { tabela: string; operacao: string; valor?: unknown; filtros: [string, unknown][] }[] = [];

  linhas(tabela: string): Linha[] {
    if (!this.dados.has(tabela)) this.dados.set(tabela, []);
    return this.dados.get(tabela)!;
  }

  limpar() {
    this.dados.clear();
    this.proximoErro = null;
    this.historico = [];
  }

  from(tabela: string) {
    return new ConsultaFalsa(this, tabela);
  }
}

class ConsultaFalsa implements PromiseLike<Resultado> {
  private operacao: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private valor: Linha | Linha[] | undefined;
  private filtros: [string, unknown][] = [];
  private ordem: { coluna: string; asc: boolean }[] = [];
  private unico: 'single' | 'maybe' | null = null;
  private faixa: [number, number] | null = null;
  private contar = false;

  constructor(
    private banco: TabelasFalsas,
    private tabela: string,
  ) {}

  select() {
    return this;
  }
  insert(valor: Linha | Linha[]) {
    this.operacao = 'insert';
    this.valor = valor;
    return this;
  }
  update(valor: Linha) {
    this.operacao = 'update';
    this.valor = valor;
    return this;
  }
  delete(opcoes?: { count?: string }) {
    this.operacao = 'delete';
    this.contar = Boolean(opcoes?.count);
    return this;
  }
  eq(coluna: string, valor: unknown) {
    this.filtros.push([coluna, valor]);
    return this;
  }
  in(coluna: string, valores: unknown[]) {
    this.filtros.push([coluna, { in: valores }]);
    return this;
  }
  is(coluna: string, valor: unknown) {
    this.filtros.push([coluna, valor]);
    return this;
  }
  order(coluna: string, opcoes?: { ascending?: boolean }) {
    this.ordem.push({ coluna, asc: opcoes?.ascending !== false });
    return this;
  }
  limit() {
    return this;
  }
  range(de: number, ate: number) {
    this.faixa = [de, ate];
    return this;
  }
  single() {
    this.unico = 'single';
    return this;
  }
  maybeSingle() {
    this.unico = 'maybe';
    return this;
  }

  private passa(l: Linha) {
    return this.filtros.every(([c, v]) =>
      v && typeof v === 'object' && 'in' in v ? (v as { in: unknown[] }).in.includes(l[c]) : l[c] === v,
    );
  }

  private executar(): Resultado {
    this.banco.historico.push({ tabela: this.tabela, operacao: this.operacao, valor: this.valor, filtros: this.filtros });
    if (this.banco.proximoErro) {
      const error = this.banco.proximoErro;
      this.banco.proximoErro = null;
      return { data: null, error };
    }
    const tabela = this.banco.linhas(this.tabela);
    let afetadas: Linha[];
    if (this.operacao === 'insert') {
      const novas = (Array.isArray(this.valor) ? this.valor : [this.valor!]).map((v) => ({
        id: crypto.randomUUID(),
        criado_em: new Date().toISOString(),
        ...v,
      }));
      tabela.push(...novas);
      afetadas = novas;
    } else if (this.operacao === 'update') {
      afetadas = tabela.filter((l) => this.passa(l));
      afetadas.forEach((l) => Object.assign(l, this.valor));
    } else if (this.operacao === 'delete') {
      afetadas = tabela.filter((l) => this.passa(l));
      this.banco.dados.set(
        this.tabela,
        tabela.filter((l) => !afetadas.includes(l)),
      );
      if (this.contar) return { data: null, error: null, count: afetadas.length };
    } else {
      afetadas = tabela.filter((l) => this.passa(l));
    }
    const ordenadas = [...afetadas].sort((a, b) => {
      for (const { coluna, asc } of this.ordem) {
        const x = String(a[coluna] ?? '');
        const y = String(b[coluna] ?? '');
        if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
      }
      return 0;
    });
    const copia = (this.faixa ? ordenadas.slice(this.faixa[0], this.faixa[1] + 1) : ordenadas).map((l) => ({ ...l }));
    if (this.unico) {
      if (copia.length === 0) {
        return this.unico === 'maybe' ? { data: null, error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } };
      }
      return { data: copia[0], error: null };
    }
    return { data: copia, error: null };
  }

  then<A = Resultado, B = never>(sucesso?: ((v: Resultado) => A | PromiseLike<A>) | null, falha?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.executar())
      .then(sucesso, falha);
  }
}
