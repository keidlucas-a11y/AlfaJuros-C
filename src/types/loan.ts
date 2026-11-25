export type RoleType = 'ADMIN' | 'USER';

export type LoanStatus = 'EM_ANALISE' | 'APROVADO' | 'QUITADO' | 'REJEITADO';

export type InstallmentStatus = 'EM_ABERTO' | 'PENDENTE' | 'PAGA' | 'PARCIAL' | 'ATRASADA' | 'CANCELADA';

export interface ClientProfile {
  id: string;
  name: string;
  cpf: string;
  email: string;
  phone: string;
  credit_limit: number;
  created_at: string;
}

export interface Installment {
  id: string;
  loan_id: string;
  number: number;
  due_date: string;
  amount: number;
  status: InstallmentStatus;
  paid_at?: string;
}

export interface Loan {
  id: string;
  user_id?: string;
  client_name: string;
  client_cpf: string;
  client_email: string;
  amount: number; // Valor solicitado
  interest_rate: number; // Taxa de juros mensal %
  months: number; // Prazo em meses
  total_payable: number; // Valor total com juros
  monthly_payment: number; // Valor da parcela
  status: LoanStatus;
  purpose: string; // Motivo do empréstimo
  created_at: string;
  installments?: Installment[];
}
