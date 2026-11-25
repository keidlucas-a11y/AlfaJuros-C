import React from 'react';
import { X, Printer, Shield, FileText, CheckCircle2 } from 'lucide-react';
import { Loan, CompanySettings } from '../types/fortecred';
import { AlfaJurosLogoIcon } from './AlfaJurosLogo';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  loan: Loan | null;
  company: CompanySettings;
}

export const FortecredContractModal: React.FC<Props> = ({
  isOpen,
  onClose,
  loan,
  company,
}) => {
  if (!isOpen || !loan) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-cyan-500/30 rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Modal Top Controls */}
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">Contrato de Empréstimo Mutuário #{loan.contract_number}</h2>
              <p className="text-xs text-slate-400">Documento pronto para impressão e assinatura digital.</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-3.5 py-2 bg-cyan-500 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-1.5 shadow-md"
            >
              <Printer className="w-4 h-4" /> Imprimir Contrato
            </button>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl bg-slate-900">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Contract Body */}
        <div className="p-8 bg-white text-slate-900 font-serif text-xs leading-relaxed max-h-[75vh] overflow-y-auto space-y-6 select-text">
          {/* Header do Contrato */}
          <div className="text-center border-b pb-4 space-y-2">
            <div className="flex justify-center mb-2">
              <AlfaJurosLogoIcon className="w-14 h-14" />
            </div>
            <h1 className="text-lg font-bold tracking-wider font-sans uppercase text-slate-900">
              CONTRATO DE MÚTUO FINANCEIRO E CRÉDITO DIRETO
            </h1>
            <p className="text-[11px] font-sans font-semibold text-slate-600">
              CONTRATO Nº {loan.contract_number} • {company.company_name}
              {loan.is_agreement && ' (TERMO DE ACORDO E RENEGOCIAÇÃO DE DÍVIDA)'}
            </p>
          </div>

          {/* Qualificação das Partes */}
          <div className="space-y-2">
            <h2 className="font-bold font-sans uppercase text-[11px] border-b border-slate-200 pb-1 text-slate-800">
              1. DAS PARTES CONTRATANTES
            </h2>
            <p>
              <strong>CREDORA / MUTUANTE:</strong> {company.company_name}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº {company.cnpj}, com sede em {company.address}, doravante denominada simplesmente <strong>CREDORA</strong>.
            </p>
            <p>
              <strong>DEVEDOR / MUTUÁRIO:</strong> {loan.client_name}, pessoa física, inscrito(a) no CPF sob o nº {loan.client_cpf}, residente e domiciliado(a) conforme cadastro, doravante denominado(a) simplesmente <strong>MUTUÁRIO</strong>.
            </p>
          </div>

          {/* Objeto e Condições do Empréstimo */}
          <div className="space-y-2">
            <h2 className="font-bold font-sans uppercase text-[11px] border-b border-slate-200 pb-1 text-slate-800">
              2. DO OBJETO E CONDIÇÕES DO CRÉDITO
            </h2>
            <p>
              O presente contrato tem por objeto a concessão de empréstimo financeiro no valor de <strong>{(loan.released_amount || loan.requested_amount || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>, sob as seguintes condições comerciais ajustadas:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Taxa de Juros Ajustada:</strong> {loan.interest_rate || 0}% ao mês ({loan.interest_type || 'SIMPLES'}).</li>
              <li><strong>Número de Parcelas:</strong> {loan.months} parcelas {(loan.periodicity || 'MENSAL').toLowerCase()}s.</li>
              <li><strong>Valor de Cada Parcela:</strong> {(loan.monthly_payment || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.</li>
              <li><strong>Total Final a Pagar:</strong> {(loan.total_payable || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.</li>
              <li><strong>Finalidade Declarada:</strong> {loan.purpose || 'Empréstimo Pessoal'}.</li>
              {loan.original_contract_number && (
                <li><strong>Contrato Original Renegociado:</strong> #{loan.original_contract_number}</li>
              )}
            </ul>
          </div>

          {/* Encargos de Atraso */}
          <div className="space-y-2">
            <h2 className="font-bold font-sans uppercase text-[11px] border-b border-slate-200 pb-1 text-slate-800">
              3. DA INADIMPLÊNCIA E ENCARGOS MORATÓRIOS
            </h2>
            <p>
              O não pagamento de qualquer parcela na data de seu vencimento sujeitará o MUTUÁRIO à incidência cumulativa dos seguintes encargos:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Multa Diária por Atraso:</strong> R$ {(loan.overdue_daily_fine || 0).toFixed(2)} por cada dia de mora.</li>
              <li><strong>Juros de Mora por Período Mensal:</strong> {loan.overdue_monthly_interest || 0}% a cada 30 dias de inadimplência completos sobre o saldo devedor.</li>
            </ul>
          </div>

          {/* Assinaturas */}
          <div className="pt-12 grid grid-cols-2 gap-8 text-center font-sans text-[11px]">
            <div>
              <div className="border-t border-slate-400 pt-1 font-bold">{company.company_name}</div>
              <p className="text-[10px] text-slate-500">Credora / Mutuante</p>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1 font-bold">{loan.client_name}</div>
              <p className="text-[10px] text-slate-500">CPF: {loan.client_cpf} (Mutuário)</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
