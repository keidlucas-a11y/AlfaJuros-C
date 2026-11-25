package com.example.data.model

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "users")
data class UserEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val email: String,
    val name: String,
    val passwordHash: String,
    val role: String, // "ADMINISTRADOR", "GERENTE", "OPERADOR", "COBRADOR"
    val phone: String = "",
    val active: Boolean = true,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(tableName = "audit_logs")
data class AuditLogEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val userId: Long,
    val userName: String,
    val userRole: String,
    val action: String, // "CRIAR", "ALTERAR", "EXCLUIR", "PAGAMENTO", "ESTORNO", "LOGIN"
    val entityName: String, // "CLIENTE", "EMPRESTIMO", "PARCELA", "CONFIGURACOES"
    val recordId: String,
    val timestamp: Long = System.currentTimeMillis(),
    val details: String = ""
)

@Entity(tableName = "clients")
data class ClientEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    // Dados Pessoais
    val fullName: String,
    val cpf: String,
    val rg: String = "",
    val birthDate: String = "",
    val gender: String = "",
    val maritalStatus: String = "",
    val profession: String = "",
    val monthlyIncome: Double = 0.0,
    val motherName: String = "",
    val fatherName: String = "",

    // Contato
    val phone: String,
    val whatsapp: String,
    val email: String = "",

    // Endereço
    val zipCode: String = "",
    val street: String = "",
    val number: String = "",
    val complement: String = "",
    val neighborhood: String = "",
    val city: String = "",
    val state: String = "",

    // Informações Financeiras & Análise de Crédito
    val bankName: String = "",
    val agency: String = "",
    val account: String = "",
    val pixKey: String = "",
    val creditLimit: Double = 5000.0,
    val internalScore: Int = 750, // 0 - 1000
    val riskClass: String = "BAIXO", // "BAIXO", "MEDIO", "ALTO"
    val active: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val notes: String = ""
)

@Entity(tableName = "client_references")
data class ClientReferenceEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val name: String,
    val relationship: String,
    val phone: String,
    val notes: String = ""
)

@Entity(tableName = "client_documents")
data class ClientDocumentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val documentType: String, // "RG", "CPF", "COMPROVANTE_RESIDENCIA", "RENDA", "CONTRATO"
    val title: String,
    val fileUri: String = "",
    val uploadTimestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "credit_analyses")
data class CreditAnalysisEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val clientName: String,
    val monthlyIncome: Double,
    val currentDebts: Double,
    val requestedAmount: Double,
    val maxSuggestedInstallment: Double,
    val suggestedCreditLimit: Double,
    val calculatedRiskClass: String, // "BAIXO", "MEDIO", "ALTO"
    val approvalStatus: String, // "APROVADO", "RECUSADO", "ANALISE"
    val evaluatorName: String,
    val evaluationTimestamp: Long = System.currentTimeMillis(),
    val notes: String = ""
)

@Entity(tableName = "loans")
data class LoanEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val contractNumber: String, // e.g. "FC-2026-101"
    val clientId: Long,
    val clientName: String,
    val clientCpf: String,
    val clientPhone: String = "",

    // Parametros do empréstimo
    val amountRequested: Double,
    val amountReleased: Double,
    val interestRatePercent: Double, // Ex: 5.0%
    val interestType: String = "SIMPLES", // "SIMPLES", "COMPOSTO", "PRICE"
    val totalInstallments: Int,
    val periodicity: String = "MENSAL", // "DIARIO", "SEMANAL", "QUINZENAL", "MENSAL"
    val paymentMethod: String = "PIX",

    // Valores Calculados
    val totalInterest: Double,
    val totalToPay: Double,
    val installmentValue: Double,
    val remainingBalance: Double,

    // Datas
    val contractTimestamp: Long = System.currentTimeMillis(),
    val firstDueDateTimestamp: Long,
    val status: String = "ATIVO", // "ATIVO", "QUITADO", "EM_ATRASO", "CANCELADO"

    // Snapshot das regras de atraso para este contrato
    val dailyPenaltyFee: Double = 10.0,
    val monthlyOverdueInterestPercent: Double = 35.0,
    val monthlyCycleDays: Int = 30,

    val observations: String = ""
)

@Entity(tableName = "loan_installments")
data class InstallmentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val loanId: Long,
    val clientId: Long,
    val clientName: String,
    val installmentNumber: Int,
    val totalInstallmentsInLoan: Int = 1,
    val dueDateTimestamp: Long,
    val originalValue: Double,
    val interestComponent: Double = 0.0,
    val principalComponent: Double = 0.0,

    // Atraso & Encargos Atualizados
    val dailyPenaltyAccumulated: Double = 0.0,
    val monthlyInterestAccumulated: Double = 0.0,
    val discountValue: Double = 0.0,
    val totalUpdatedValue: Double = originalValue,
    val paidValue: Double = 0.0,
    val remainingBalance: Double = originalValue,

    val status: String = "ABERTO", // "PAGO", "ABERTO", "ATRASADO", "PARCIAL", "CANCELADO"
    val lastRecalculatedTimestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "payments")
data class PaymentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val loanId: Long,
    val installmentId: Long,
    val clientId: Long,
    val clientName: String,
    val receiptNumber: String, // Ex: "REC-88401"
    val amountPaid: Double,
    val principalPaid: Double = amountPaid,
    val interestPaid: Double = 0.0,
    val penaltyPaid: Double = 0.0,
    val discountApplied: Double = 0.0,
    val paymentMethod: String, // "DINHEIRO", "PIX", "TRANSFERENCIA", "DEBITO", "CREDITO"
    val paymentTimestamp: Long = System.currentTimeMillis(),
    val operatorName: String,

    // Estorno
    val isReversed: Boolean = false,
    val reverseReason: String = "",
    val reversedBy: String = "",
    val reversedTimestamp: Long = 0
)

@Entity(tableName = "collection_attempts")
data class CollectionAttemptEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val clientName: String,
    val loanId: Long = 0,
    val installmentId: Long = 0,
    val contactType: String, // "WHATSAPP", "LIGACAO", "VISITA", "EMAIL"
    val result: String, // "SUCESSO", "PROMESSA_PAGAMENTO", "SEM_RESPOSTA", "RECUSADO"
    val promiseDateTimestamp: Long = 0,
    val notes: String = "",
    val operatorName: String,
    val timestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "cash_transactions")
data class CashTransactionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val type: String, // "ENTRADA", "SAIDA"
    val category: String, // "PAGAMENTO_PARCELA", "LIBERACAO_EMPRESTIMO", "JUROS", "MULTA", "DESPESA", "OUTROS"
    val amount: Double,
    val description: String,
    val paymentMethod: String = "PIX",
    val operatorName: String,
    val timestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "system_settings")
data class SystemSettingsEntity(
    @PrimaryKey val id: Int = 1,
    val companyName: String = "AlfaJuros Empréstimos & Soluções Financeiras",
    val companyCnpj: String = "12.345.678/0001-90",
    val companyPhone: String = "(11) 98888-7777",
    val companyEmail: String = "contato@alfajuros.com.br",
    val companyAddress: String = "Av. Paulista, 1000 - São Paulo/SP",
    val companyPixKey: String = "12.345.678/0001-90",

    // Encargos de Atraso Globais Padrão
    val defaultDailyPenaltyFee: Double = 10.0,
    val defaultMonthlyInterestPercent: Double = 35.0,
    val defaultMonthlyCycleDays: Int = 30,
    val applyDailyPenalty: Boolean = true,
    val applyMonthlyInterest: Boolean = true,
    val interestBaseType: String = "VALOR_ORIGINAL", // "VALOR_ORIGINAL" or "SALDO_RESTANTE"
    val accumulativeInterest: Boolean = false,

    // Notificações & WhatsApp
    val whatsappTemplateDueToday: String = "Olá [NOME], sua parcela no valor de [VALOR] do contrato [CONTRATO] vence hoje. Segue chave Pix para pagamento: [PIX]. Agradecemos a parceria!",
    val whatsappTemplateOverdue: String = "Olá [NOME], identificamos que sua parcela no valor de [VALOR] referente ao contrato [CONTRATO] está com [DIAS] dias de atraso. Evite novos encargos pagando hoje.",
    val whatsappTemplateReceipt: String = "Olá [NOME], recebemos seu pagamento de [VALOR] referente ao contrato [CONTRATO]. Recibo nº [RECIBO]. Obrigado!",

    // Contrato
    val contractClauseText: String = "Pelo presente instrumento particular, a credora AlfaJuros concede o empréstimo acima discriminado ao devedor. O devedor se compromete a pagar as parcelas nas datas estipuladas. Em caso de inadimplência, incidirão multa diária configurada de R$ 10,00 e juros moratórios de 35% ao mês sobre a parcela."
)
