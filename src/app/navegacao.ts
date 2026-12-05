import {
  Banknote, BarChart3, Calculator, CalendarDays, Cog, DatabaseBackup, FileClock, Handshake, LayoutDashboard, Megaphone, Package,
  UserCircle, Users, Wallet, CreditCard, KeyRound, UserCog, type LucideIcon,
} from 'lucide-react';

export interface ItemNavegacao {
  caminho: string;
  rotulo: string;
  icone: LucideIcon;
  /** Etapa do plano em que a tela é reconstruída. */
  etapa: number;
  /** Aparece na barra inferior do celular. */
  atalhoCelular?: boolean;
}

export interface GrupoNavegacao {
  titulo: string;
  itens: ItemNavegacao[];
}

export const NAVEGACAO: GrupoNavegacao[] = [
  {
    titulo: 'Visão geral',
    itens: [{ caminho: '/', rotulo: 'Painel', icone: LayoutDashboard, etapa: 7, atalhoCelular: true }],
  },
  {
    titulo: 'Operação',
    itens: [
      { caminho: '/clientes', rotulo: 'Clientes', icone: Users, etapa: 5, atalhoCelular: true },
      { caminho: '/emprestimos', rotulo: 'Empréstimos', icone: Banknote, etapa: 5, atalhoCelular: true },
      { caminho: '/acordos', rotulo: 'Acordos', icone: Handshake, etapa: 5 },
      { caminho: '/cobrancas', rotulo: 'Cobranças', icone: Megaphone, etapa: 6, atalhoCelular: true },
      { caminho: '/calendario', rotulo: 'Calendário', icone: CalendarDays, etapa: 6 },
      { caminho: '/caixa', rotulo: 'Caixa', icone: Wallet, etapa: 6 },
      { caminho: '/brique', rotulo: 'Brique', icone: Package, etapa: 6 },
    ],
  },
  {
    titulo: 'Ferramentas',
    itens: [
      { caminho: '/simulador', rotulo: 'Simulador', icone: Calculator, etapa: 5 },
      { caminho: '/relatorios', rotulo: 'Relatórios', icone: BarChart3, etapa: 7 },
    ],
  },
  {
    titulo: 'Sistema',
    itens: [
      { caminho: '/auditoria', rotulo: 'Auditoria', icone: FileClock, etapa: 7 },
      { caminho: '/backup', rotulo: 'Backup', icone: DatabaseBackup, etapa: 7 },
      { caminho: '/configuracoes', rotulo: 'Configurações', icone: Cog, etapa: 7 },
      { caminho: '/assinatura', rotulo: 'Assinatura', icone: CreditCard, etapa: 4 },
      { caminho: '/perfil', rotulo: 'Meu perfil', icone: UserCircle, etapa: 7 },
    ],
  },
];

export const TODOS_ITENS = NAVEGACAO.flatMap((g) => g.itens);

/** Só aparece no menu para o administrador (o servidor confere em cada operação). */
export const GRUPO_ADMIN: GrupoNavegacao = {
  titulo: 'Administração',
  itens: [
    { caminho: '/admin/usuarios', rotulo: 'Usuários', icone: UserCog, etapa: 8 },
    { caminho: '/admin', rotulo: 'Liberar acesso', icone: KeyRound, etapa: 8 },
  ],
};
