import React from 'react';
import { PieChart, Download, Printer, FileText, DollarSign, Users, CheckCircle2 } from 'lucide-react';
import { ClientProfile, Loan, CashTransaction } from '../types/fortecred';

interface Props {
  clients: ClientProfile[];
  loans: Loan[];
  cashTransactions: CashTransaction[];
}

export const FortecredReportsView: React.FC<Props> = ({
  clients,
  loans,
  cashTransactions,
}) => {
  const downloadCSV = (filename: string, rows: object[]) => {
    if (!rows || !rows.length) return;
    const separator = ';';
    const keys = Object.keys(rows[0]);
    const csvContent =
      keys.join(separator) +
      '\n' +
      rows
        .map((row) =>
          keys
            .map((k) => {
              let cell = (row as any)[k] === null || (row as any)[k] === undefined ? '' : (row as any)[k];
              cell = cell instanceof Date ? cell.toLocaleString() : cell.toString();
              cell = cell.replace(/"/g, '""');
              return `"${cell}"`;
            })
            .join(separator)
        )
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportClients = () => {
    const data = clients.map((c) => ({
      Nome: c.name,
      CPF: c.cpf,
      Telefone: c.phone,
      Renda: c.monthly_income,
      Risco: c.risk_class,
    }));
    downloadCSV('alfajuros_clientes', data);
  };

  const handleExportLoans = () => {
    const data = loans.map((l) => ({
      Contrato: l.contract_number,
      Cliente: l.client_name,
      CPF: l.client_cpf,
      Valor_Liberado: l.released_amount,
      Total_a_Pagar: l.total_payable,
      Taxa_Juros: l.interest_rate,
      Parcelas: l.months,
      Status: l.status,
    }));
    downloadCSV('alfajuros_emprestimos', data);
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-black text-white flex items-center gap-2">
            <PieChart className="w-5 h-5 text-cyan-400" /> Relatórios Gerenciais & Exportação
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Exporte relatórios em formato CSV compatíveis com Excel/Google Sheets ou imprima extratos.
          </p>
        </div>

        <button
          onClick={() => window.print()}
          className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition-colors flex items-center gap-2 border border-slate-700 shrink-0"
        >
          <Printer className="w-4 h-4 text-cyan-400" /> Imprimir Balanço
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 className="font-bold text-white text-sm">Relatório de Clientes</h3>
          <p className="text-xs text-slate-400">
            Exporta a lista completa de clientes cadastrados, rendas e dados de risco.
          </p>
          <button
            onClick={handleExportClients}
            className="px-4 py-2 bg-cyan-500 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Exportar Clientes (CSV)
          </button>
        </div>

        <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
          <h3 className="font-bold text-white text-sm">Relatório de Carteira de Empréstimos</h3>
          <p className="text-xs text-slate-400">
            Exporta a base de contratos ativos, valores totais contratados, taxas de juros e parcelamento.
          </p>
          <button
            onClick={handleExportLoans}
            className="px-4 py-2 bg-emerald-500 text-black font-extrabold rounded-xl text-xs flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Exportar Empréstimos (CSV)
          </button>
        </div>
      </div>
    </div>
  );
};
