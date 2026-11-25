package com.example.data.repository

import com.example.data.db.AppDatabase
import com.example.data.model.*
import com.example.util.FinanceCalculator
import com.example.util.FormatUtils
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import java.util.Calendar

class ForteCredRepository(private val db: AppDatabase) {

    // Users & Audit
    val allUsers: Flow<List<UserEntity>> = db.userDao().getAllUsers()
    val allAuditLogs: Flow<List<AuditLogEntity>> = db.auditDao().getAllAuditLogs()

    suspend fun getUserByEmail(email: String) = db.userDao().getUserByEmail(email)

    suspend fun logAction(userId: Long, userName: String, userRole: String, action: String, entityName: String, recordId: String, details: String) {
        db.auditDao().insertLog(
            AuditLogEntity(
                userId = userId,
                userName = userName,
                userRole = userRole,
                action = action,
                entityName = entityName,
                recordId = recordId,
                details = details
            )
        )
    }

    // Settings
    val settingsFlow: Flow<SystemSettingsEntity?> = db.settingsDao().getSettingsFlow()
    suspend fun getSettings(): SystemSettingsEntity {
        return db.settingsDao().getSettings() ?: SystemSettingsEntity().also {
            db.settingsDao().insertOrUpdateSettings(it)
        }
    }

    suspend fun updateSettings(settings: SystemSettingsEntity, currentUser: UserEntity) {
        db.settingsDao().insertOrUpdateSettings(settings)
        logAction(currentUser.id, currentUser.name, currentUser.role, "ALTERAR", "CONFIGURACOES", "GLOBAL", "Atualizou configurações de encargos e modelos de mensagem.")
    }

    // Clients
    val allClients: Flow<List<ClientEntity>> = db.clientDao().getAllClients()

    suspend fun getClientById(id: Long) = db.clientDao().getClientById(id)

    suspend fun saveClient(client: ClientEntity, currentUser: UserEntity): Long {
        val isNew = client.id == 0L
        val id = db.clientDao().insertClient(client)
        logAction(
            currentUser.id, currentUser.name, currentUser.role,
            if (isNew) "CRIAR" else "ALTERAR",
            "CLIENTE", id.toString(),
            "${if (isNew) "Cadastrou" else "Atualizou"} cliente ${client.fullName} (CPF: ${client.cpf})"
        )
        return id
    }

    suspend fun deleteClient(clientId: Long, currentUser: UserEntity) {
        val client = db.clientDao().getClientById(clientId)
        db.clientDao().softDeleteClient(clientId)
        logAction(currentUser.id, currentUser.name, currentUser.role, "EXCLUIR", "CLIENTE", clientId.toString(), "Inativou cliente ${client?.fullName}")
    }

    fun getClientReferences(clientId: Long) = db.clientDao().getReferencesForClient(clientId)
    suspend fun addClientReference(ref: ClientReferenceEntity) = db.clientDao().insertReference(ref)

    fun getClientDocuments(clientId: Long) = db.clientDao().getDocumentsForClient(clientId)
    suspend fun addClientDocument(doc: ClientDocumentEntity) = db.clientDao().insertDocument(doc)

    // Credit Analysis
    val allCreditAnalyses: Flow<List<CreditAnalysisEntity>> = db.creditAnalysisDao().getAllAnalyses()
    suspend fun saveCreditAnalysis(analysis: CreditAnalysisEntity, currentUser: UserEntity): Long {
        val id = db.creditAnalysisDao().insertAnalysis(analysis)
        logAction(currentUser.id, currentUser.name, currentUser.role, "ANÁLISE_CRÉDITO", "CLIENTE", analysis.clientId.toString(), "Realizou análise de crédito para ${analysis.clientName}. Resultado: ${analysis.approvalStatus}")
        return id
    }

    // Loans
    val allLoans: Flow<List<LoanEntity>> = db.loanDao().getAllLoans()
    fun getLoansForClient(clientId: Long) = db.loanDao().getLoansForClient(clientId)
    suspend fun getLoanById(id: Long) = db.loanDao().getLoanById(id)

    suspend fun createLoan(
        client: ClientEntity,
        amountRequested: Double,
        ratePercent: Double,
        interestType: String,
        totalInstallments: Int,
        periodicity: String,
        firstDueDate: Long,
        paymentMethod: String,
        observations: String,
        currentUser: UserEntity
    ): Long {
        val settings = getSettings()
        val sim = FinanceCalculator.calculateLoanSimulation(
            amount = amountRequested,
            ratePercent = ratePercent,
            interestType = interestType,
            installmentsCount = totalInstallments,
            periodicity = periodicity,
            firstDueDateTimestamp = firstDueDate
        )

        val contractNo = "FC-${Calendar.getInstance().get(Calendar.YEAR)}-${(100..999).random()}"

        val loan = LoanEntity(
            contractNumber = contractNo,
            clientId = client.id,
            clientName = client.fullName,
            clientCpf = client.cpf,
            clientPhone = client.phone,
            amountRequested = amountRequested,
            amountReleased = amountRequested,
            interestRatePercent = ratePercent,
            interestType = interestType,
            totalInstallments = totalInstallments,
            periodicity = periodicity,
            paymentMethod = paymentMethod,
            totalInterest = sim.totalInterest,
            totalToPay = sim.totalToPay,
            installmentValue = sim.installmentValue,
            remainingBalance = sim.totalToPay,
            firstDueDateTimestamp = firstDueDate,
            dailyPenaltyFee = settings.defaultDailyPenaltyFee,
            monthlyOverdueInterestPercent = settings.defaultMonthlyInterestPercent,
            monthlyCycleDays = settings.defaultMonthlyCycleDays,
            observations = observations,
            status = "ATIVO"
        )

        val loanId = db.loanDao().insertLoan(loan)

        val installments = sim.schedule.map { s ->
            InstallmentEntity(
                loanId = loanId,
                clientId = client.id,
                clientName = client.fullName,
                installmentNumber = s.number,
                totalInstallmentsInLoan = totalInstallments,
                dueDateTimestamp = s.dueDate,
                originalValue = s.originalValue,
                interestComponent = s.interestComponent,
                principalComponent = s.principalComponent,
                totalUpdatedValue = s.originalValue,
                paidValue = 0.0,
                remainingBalance = s.originalValue,
                status = "ABERTO"
            )
        }
        db.installmentDao().insertInstallments(installments)

        // Cash outflow for loan release
        db.cashDao().insertTransaction(
            CashTransactionEntity(
                type = "SAIDA",
                category = "LIBERACAO_EMPRESTIMO",
                amount = amountRequested,
                description = "Liberação do empréstimo $contractNo - ${client.fullName}",
                paymentMethod = paymentMethod,
                operatorName = currentUser.name
            )
        )

        logAction(currentUser.id, currentUser.name, currentUser.role, "CRIAR", "EMPRESTIMO", loanId.toString(), "Criou empréstimo $contractNo para ${client.fullName} no valor de ${FormatUtils.formatCurrency(amountRequested)}")

        return loanId
    }

    // Installments
    val allInstallments: Flow<List<InstallmentEntity>> = db.installmentDao().getAllInstallments()
    fun getInstallmentsForLoan(loanId: Long) = db.installmentDao().getInstallmentsForLoan(loanId)
    fun getInstallmentsForClient(clientId: Long) = db.installmentDao().getInstallmentsForClient(clientId)

    suspend fun getRecalculatedInstallment(installmentId: Long): InstallmentEntity? {
        val inst = db.installmentDao().getInstallmentById(installmentId) ?: return null
        if (inst.status == "PAGO" || inst.status == "CANCELADO") return inst

        val settings = getSettings()
        val loan = db.loanDao().getLoanById(inst.loanId)

        val dailyFee = loan?.dailyPenaltyFee ?: settings.defaultDailyPenaltyFee
        val monthlyRate = loan?.monthlyOverdueInterestPercent ?: settings.defaultMonthlyInterestPercent
        val cycleDays = loan?.monthlyCycleDays ?: settings.defaultMonthlyCycleDays

        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            currentDateTimestamp = System.currentTimeMillis(),
            originalValue = inst.originalValue,
            paidValueSoFar = inst.paidValue,
            dailyFeePerDay = dailyFee,
            applyDailyFee = settings.applyDailyPenalty,
            monthlyInterestPercent = monthlyRate,
            applyMonthlyInterest = settings.applyMonthlyInterest,
            monthlyCycleDays = cycleDays,
            interestBaseType = settings.interestBaseType,
            discountApplied = inst.discountValue
        )

        val newStatus = when {
            breakdown.remainingBalance <= 0.01 -> "PAGO"
            breakdown.paidValueSoFar > 0 -> "PARCIAL"
            breakdown.daysOverdue > 0 -> "ATRASADO"
            else -> "ABERTO"
        }

        val updated = inst.copy(
            dailyPenaltyAccumulated = breakdown.accumulatedDailyPenalty,
            monthlyInterestAccumulated = breakdown.accumulatedMonthlyInterest,
            totalUpdatedValue = breakdown.totalUpdatedValue,
            remainingBalance = breakdown.remainingBalance,
            status = newStatus,
            lastRecalculatedTimestamp = System.currentTimeMillis()
        )

        db.installmentDao().updateInstallment(updated)
        return updated
    }

    // Payments & Partial Payments
    val allPayments: Flow<List<PaymentEntity>> = db.paymentDao().getAllPayments()

    suspend fun registerPayment(
        installmentId: Long,
        amountToPay: Double,
        discountApplied: Double,
        paymentMethod: String,
        currentUser: UserEntity
    ): PaymentEntity? {
        val inst = getRecalculatedInstallment(installmentId) ?: return null
        val loan = db.loanDao().getLoanById(inst.loanId) ?: return null

        val receiptNo = "REC-${System.currentTimeMillis().toString().takeLast(6)}"
        val actualPaid = amountToPay

        val newPaidTotal = inst.paidValue + actualPaid
        val newDiscountTotal = inst.discountValue + discountApplied

        val settings = getSettings()
        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            currentDateTimestamp = System.currentTimeMillis(),
            originalValue = inst.originalValue,
            paidValueSoFar = newPaidTotal,
            dailyFeePerDay = loan.dailyPenaltyFee,
            applyDailyFee = settings.applyDailyPenalty,
            monthlyInterestPercent = loan.monthlyOverdueInterestPercent,
            applyMonthlyInterest = settings.applyMonthlyInterest,
            monthlyCycleDays = loan.monthlyCycleDays,
            interestBaseType = settings.interestBaseType,
            discountApplied = newDiscountTotal
        )

        val newStatus = if (breakdown.remainingBalance <= 0.01) "PAGO" else "PARCIAL"

        val updatedInst = inst.copy(
            discountValue = newDiscountTotal,
            paidValue = newPaidTotal,
            totalUpdatedValue = breakdown.totalUpdatedValue,
            remainingBalance = breakdown.remainingBalance,
            status = newStatus
        )
        db.installmentDao().updateInstallment(updatedInst)

        // Update Loan remaining balance
        val newLoanBalance = Math.max(0.0, loan.remainingBalance - actualPaid)
        val allLoanInsts = db.installmentDao().getInstallmentsForLoan(loan.id).first()
        val isAllPaid = allLoanInsts.all { if (it.id == inst.id) newStatus == "PAGO" else it.status == "PAGO" }
        val loanStatus = if (isAllPaid) "QUITADO" else if (loan.status == "EM_ATRASO" && newStatus == "PAGO") "ATIVO" else loan.status

        db.loanDao().updateLoan(
            loan.copy(
                remainingBalance = newLoanBalance,
                status = loanStatus
            )
        )

        // Save Payment record
        val payment = PaymentEntity(
            loanId = loan.id,
            installmentId = inst.id,
            clientId = inst.clientId,
            clientName = inst.clientName,
            receiptNumber = receiptNo,
            amountPaid = actualPaid,
            principalPaid = Math.min(actualPaid, inst.originalValue),
            interestPaid = Math.max(0.0, actualPaid - inst.originalValue),
            penaltyPaid = breakdown.accumulatedDailyPenalty,
            discountApplied = discountApplied,
            paymentMethod = paymentMethod,
            operatorName = currentUser.name
        )
        val pId = db.paymentDao().insertPayment(payment)

        // Cash Entry
        db.cashDao().insertTransaction(
            CashTransactionEntity(
                type = "ENTRADA",
                category = "PAGAMENTO_PARCELA",
                amount = actualPaid,
                description = "Recebimento Parcela ${inst.installmentNumber}/${inst.totalInstallmentsInLoan} (${loan.contractNumber}) - ${inst.clientName}",
                paymentMethod = paymentMethod,
                operatorName = currentUser.name
            )
        )

        logAction(currentUser.id, currentUser.name, currentUser.role, "PAGAMENTO", "PARCELA", inst.id.toString(), "Registrou pagamento de ${FormatUtils.formatCurrency(actualPaid)} na parcela ${inst.installmentNumber} do contrato ${loan.contractNumber}")

        return payment.copy(id = pId)
    }

    // Payment Estorno (Reversal)
    suspend fun reversePayment(paymentId: Long, reason: String, currentUser: UserEntity): Boolean {
        val payment = db.paymentDao().getPaymentById(paymentId) ?: return false
        if (payment.isReversed) return false

        val updatedPayment = payment.copy(
            isReversed = true,
            reverseReason = reason,
            reversedBy = currentUser.name,
            reversedTimestamp = System.currentTimeMillis()
        )
        db.paymentDao().updatePayment(updatedPayment)

        // Restore installment status
        val inst = db.installmentDao().getInstallmentById(payment.installmentId)
        if (inst != null) {
            val restoredPaid = Math.max(0.0, inst.paidValue - payment.amountPaid)
            val restoredDiscount = Math.max(0.0, inst.discountValue - payment.discountApplied)
            val newBalance = inst.totalUpdatedValue - restoredPaid
            val restoredStatus = if (restoredPaid <= 0.01) "ABERTO" else "PARCIAL"

            db.installmentDao().updateInstallment(
                inst.copy(
                    paidValue = restoredPaid,
                    discountValue = restoredDiscount,
                    remainingBalance = newBalance,
                    status = restoredStatus
                )
            )
        }

        // Restore loan balance
        val loan = db.loanDao().getLoanById(payment.loanId)
        if (loan != null) {
            db.loanDao().updateLoan(
                loan.copy(
                    remainingBalance = loan.remainingBalance + payment.amountPaid,
                    status = if (loan.status == "QUITADO") "ATIVO" else loan.status
                )
            )
        }

        // Cash Outflow transaction for reversal
        db.cashDao().insertTransaction(
            CashTransactionEntity(
                type = "SAIDA",
                category = "ESTORNO",
                amount = payment.amountPaid,
                description = "Estorno do recibo ${payment.receiptNumber} (${payment.clientName}) - Motivo: $reason",
                paymentMethod = payment.paymentMethod,
                operatorName = currentUser.name
            )
        )

        logAction(currentUser.id, currentUser.name, currentUser.role, "ESTORNO", "PAGAMENTO", payment.id.toString(), "Estornou pagamento ${payment.receiptNumber} no valor de ${FormatUtils.formatCurrency(payment.amountPaid)}. Motivo: $reason")
        return true
    }

    // Collections
    val allCollectionAttempts: Flow<List<CollectionAttemptEntity>> = db.collectionDao().getAllAttempts()
    suspend fun saveCollectionAttempt(attempt: CollectionAttemptEntity, currentUser: UserEntity): Long {
        val id = db.collectionDao().insertAttempt(attempt)
        logAction(currentUser.id, currentUser.name, currentUser.role, "COBRANÇA", "CLIENTE", attempt.clientId.toString(), "Registrou cobrança (${attempt.contactType}) para ${attempt.clientName}. Resultado: ${attempt.result}")
        return id
    }

    // Cash Flow
    val allCashTransactions: Flow<List<CashTransactionEntity>> = db.cashDao().getAllTransactions()
    suspend fun saveCashTransaction(tx: CashTransactionEntity, currentUser: UserEntity): Long {
        val id = db.cashDao().insertTransaction(tx)
        logAction(currentUser.id, currentUser.name, currentUser.role, "CAIXA", "TRANSAÇÃO", id.toString(), "Lançamento de ${tx.type}: ${FormatUtils.formatCurrency(tx.amount)} (${tx.description})")
        return id
    }
}
