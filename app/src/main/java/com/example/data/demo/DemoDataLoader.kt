package com.example.data.demo

import com.example.data.db.AppDatabase
import com.example.data.model.*
import com.example.util.FinanceCalculator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Calendar

object DemoDataLoader {

    suspend fun loadDemoDataIfNeeded(db: AppDatabase) = withContext(Dispatchers.IO) {
        val existingUsers = db.userDao().getUserByEmail("admin@alfajuros.com") ?: db.userDao().getUserByEmail("admin@fortecred.com")
        if (existingUsers == null) {
            forceLoadDemoData(db)
        }
    }

    suspend fun forceLoadDemoData(db: AppDatabase) = withContext(Dispatchers.IO) {
        // 1. Initial Settings
        val settings = SystemSettingsEntity(
            id = 1,
            companyName = "AlfaJuros Soluções Financeiras",
            companyCnpj = "38.912.401/0001-88",
            companyPhone = "(11) 99482-1020",
            companyEmail = "contato@alfajuros.com.br",
            companyAddress = "Av. Paulista, 1500 - São Paulo/SP",
            companyPixKey = "38.912.401/0001-88",
            defaultDailyPenaltyFee = 10.0,
            defaultMonthlyInterestPercent = 35.0,
            defaultMonthlyCycleDays = 30
        )
        db.settingsDao().insertOrUpdateSettings(settings)

        // 2. Users with different roles
        val admin = UserEntity(
            email = "admin@alfajuros.com",
            name = "Administrador Geral",
            passwordHash = "admin123",
            role = "ADMINISTRADOR",
            phone = "(11) 99999-0001"
        )
        val manager = UserEntity(
            email = "gerente@alfajuros.com",
            name = "Gerente Financeiro",
            passwordHash = "gerente123",
            role = "GERENTE",
            phone = "(11) 99999-0002"
        )
        val operator = UserEntity(
            email = "operador@alfajuros.com",
            name = "Operador de Crédito",
            passwordHash = "operador123",
            role = "OPERADOR",
            phone = "(11) 99999-0003"
        )
        val collector = UserEntity(
            email = "cobrador@alfajuros.com",
            name = "Cobrador de Campo",
            passwordHash = "cobrador123",
            role = "COBRADOR",
            phone = "(11) 99999-0004"
        )

        val adminId = db.userDao().insertUser(admin)
        db.userDao().insertUser(manager)
        db.userDao().insertUser(operator)
        db.userDao().insertUser(collector)

        // Audit Log
        db.auditDao().insertLog(
            AuditLogEntity(
                userId = adminId,
                userName = "Administrador Geral",
                userRole = "ADMINISTRADOR",
                action = "INICIALIZACAO",
                entityName = "SISTEMA",
                recordId = "DEMO_DATA",
                details = "Carregamento de dados de demonstração AlfaJuros efetuado com sucesso."
            )
        )

        // 3. Clients
        val client1 = ClientEntity(
            fullName = "Carlos Eduardo Silva",
            cpf = "123.456.789-00",
            rg = "29.812.903-X",
            birthDate = "15/04/1985",
            gender = "Masculino",
            maritalStatus = "Casado",
            profession = "Engenheiro de Software",
            monthlyIncome = 8500.0,
            motherName = "Maria das dores Silva",
            phone = "(11) 98123-4567",
            whatsapp = "11981234567",
            email = "carlos.silva@email.com",
            zipCode = "01310-100",
            street = "Av. Paulista",
            number = "1000",
            neighborhood = "Bela Vista",
            city = "São Paulo",
            state = "SP",
            creditLimit = 15000.0,
            internalScore = 880,
            riskClass = "BAIXO"
        )

        val client2 = ClientEntity(
            fullName = "Ana Paula Oliveira",
            cpf = "234.567.890-11",
            rg = "32.102.944-1",
            birthDate = "22/08/1990",
            gender = "Feminino",
            maritalStatus = "Solteira",
            profession = "Comerciante",
            monthlyIncome = 4200.0,
            motherName = "Lucia Oliveira",
            phone = "(11) 97654-3210",
            whatsapp = "11976543210",
            email = "ana.oliveira@email.com",
            zipCode = "04001-001",
            street = "Rua Vergueiro",
            number = "450",
            neighborhood = "Vila Mariana",
            city = "São Paulo",
            state = "SP",
            creditLimit = 8000.0,
            internalScore = 640,
            riskClass = "MEDIO"
        )

        val client3 = ClientEntity(
            fullName = "Marcos Roberto Santos",
            cpf = "345.678.901-22",
            rg = "41.802.110-8",
            birthDate = "10/11/1978",
            gender = "Masculino",
            maritalStatus = "Divorciado",
            profession = "Motorista",
            monthlyIncome = 3100.0,
            motherName = "Francisca Santos",
            phone = "(11) 99112-8833",
            whatsapp = "11991128833",
            email = "marcos.santos@email.com",
            zipCode = "08210-000",
            street = "Rua Itaquera",
            number = "78",
            neighborhood = "Itaquera",
            city = "São Paulo",
            state = "SP",
            creditLimit = 4000.0,
            internalScore = 420,
            riskClass = "ALTO"
        )

        val c1Id = db.clientDao().insertClient(client1)
        val c2Id = db.clientDao().insertClient(client2)
        val c3Id = db.clientDao().insertClient(client3)

        // References for client 1
        db.clientDao().insertReference(
            ClientReferenceEntity(
                clientId = c1Id,
                name = "Roberto Silva",
                relationship = "Irmão",
                phone = "(11) 98877-6655",
                notes = "Contato comercial"
            )
        )

        // 4. Loans and Installments
        val now = Calendar.getInstance()

        // Loan 1: Carlos Silva (Active, partially paid)
        val contractDate1 = Calendar.getInstance().apply { add(Calendar.MONTH, -2) }.timeInMillis
        val firstDueDate1 = Calendar.getInstance().apply { add(Calendar.MONTH, -1) }.timeInMillis

        val sim1 = FinanceCalculator.calculateLoanSimulation(
            amount = 10000.0,
            ratePercent = 5.0,
            interestType = "SIMPLES",
            installmentsCount = 5,
            periodicity = "MENSAL",
            firstDueDateTimestamp = firstDueDate1
        )

        val loan1 = LoanEntity(
            contractNumber = "FC-2026-001",
            clientId = c1Id,
            clientName = client1.fullName,
            clientCpf = client1.cpf,
            clientPhone = client1.phone,
            amountRequested = 10000.0,
            amountReleased = 10000.0,
            interestRatePercent = 5.0,
            interestType = "SIMPLES",
            totalInstallments = 5,
            periodicity = "MENSAL",
            paymentMethod = "PIX",
            totalInterest = sim1.totalInterest,
            totalToPay = sim1.totalToPay,
            installmentValue = sim1.installmentValue,
            remainingBalance = sim1.totalToPay - sim1.installmentValue,
            contractTimestamp = contractDate1,
            firstDueDateTimestamp = firstDueDate1,
            status = "ATIVO"
        )

        val loan1Id = db.loanDao().insertLoan(loan1)

        val installmentsList1 = sim1.schedule.mapIndexed { idx, s ->
            val isFirstPaid = idx == 0
            InstallmentEntity(
                loanId = loan1Id,
                clientId = c1Id,
                clientName = client1.fullName,
                installmentNumber = s.number,
                totalInstallmentsInLoan = 5,
                dueDateTimestamp = s.dueDate,
                originalValue = s.originalValue,
                interestComponent = s.interestComponent,
                principalComponent = s.principalComponent,
                paidValue = if (isFirstPaid) s.originalValue else 0.0,
                remainingBalance = if (isFirstPaid) 0.0 else s.originalValue,
                status = if (isFirstPaid) "PAGO" else "ABERTO"
            )
        }
        db.installmentDao().insertInstallments(installmentsList1)

        // Payment record for Loan 1
        db.paymentDao().insertPayment(
            PaymentEntity(
                loanId = loan1Id,
                installmentId = 1,
                clientId = c1Id,
                clientName = client1.fullName,
                receiptNumber = "REC-2026-101",
                amountPaid = sim1.installmentValue,
                paymentMethod = "PIX",
                paymentTimestamp = firstDueDate1,
                operatorName = "Operador de Crédito"
            )
        )

        // Cash transaction
        db.cashDao().insertTransaction(
            CashTransactionEntity(
                type = "SAIDA",
                category = "LIBERACAO_EMPRESTIMO",
                amount = 10000.0,
                description = "Liberação do empréstimo FC-2026-001 - ${client1.fullName}",
                operatorName = "Gerente Financeiro",
                timestamp = contractDate1
            )
        )
        db.cashDao().insertTransaction(
            CashTransactionEntity(
                type = "ENTRADA",
                category = "PAGAMENTO_PARCELA",
                amount = sim1.installmentValue,
                description = "Pagamento parcela 1/5 FC-2026-001 - ${client1.fullName}",
                operatorName = "Operador de Crédito",
                timestamp = firstDueDate1
            )
        )

        // Loan 2: Marcos Santos (OVERDUE with daily fee R$10 and monthly interest 35%)
        val contractDate2 = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -40) }.timeInMillis
        val firstDueDate2 = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -37) }.timeInMillis

        val sim2 = FinanceCalculator.calculateLoanSimulation(
            amount = 3000.0,
            ratePercent = 10.0,
            interestType = "SIMPLES",
            installmentsCount = 3,
            periodicity = "MENSAL",
            firstDueDateTimestamp = firstDueDate2
        )

        val loan2 = LoanEntity(
            contractNumber = "FC-2026-002",
            clientId = c3Id,
            clientName = client3.fullName,
            clientCpf = client3.cpf,
            clientPhone = client3.phone,
            amountRequested = 3000.0,
            amountReleased = 3000.0,
            interestRatePercent = 10.0,
            interestType = "SIMPLES",
            totalInstallments = 3,
            periodicity = "MENSAL",
            paymentMethod = "DINHEIRO",
            totalInterest = sim2.totalInterest,
            totalToPay = sim2.totalToPay,
            installmentValue = sim2.installmentValue,
            remainingBalance = sim2.totalToPay,
            contractTimestamp = contractDate2,
            firstDueDateTimestamp = firstDueDate2,
            status = "EM_ATRASO"
        )
        val loan2Id = db.loanDao().insertLoan(loan2)

        // Calculate exact 37 days overdue for first installment
        val calc2 = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = firstDueDate2,
            currentDateTimestamp = System.currentTimeMillis(),
            originalValue = sim2.installmentValue,
            dailyFeePerDay = 10.0,
            monthlyInterestPercent = 35.0,
            monthlyCycleDays = 30
        )

        val inst2_1 = InstallmentEntity(
            loanId = loan2Id,
            clientId = c3Id,
            clientName = client3.fullName,
            installmentNumber = 1,
            totalInstallmentsInLoan = 3,
            dueDateTimestamp = firstDueDate2,
            originalValue = sim2.installmentValue,
            interestComponent = sim2.schedule[0].interestComponent,
            principalComponent = sim2.schedule[0].principalComponent,
            dailyPenaltyAccumulated = calc2.accumulatedDailyPenalty,
            monthlyInterestAccumulated = calc2.accumulatedMonthlyInterest,
            totalUpdatedValue = calc2.totalUpdatedValue,
            paidValue = 0.0,
            remainingBalance = calc2.remainingBalance,
            status = "ATRASADO"
        )

        val inst2_2 = InstallmentEntity(
            loanId = loan2Id,
            clientId = c3Id,
            clientName = client3.fullName,
            installmentNumber = 2,
            totalInstallmentsInLoan = 3,
            dueDateTimestamp = sim2.schedule[1].dueDate,
            originalValue = sim2.installmentValue,
            interestComponent = sim2.schedule[1].interestComponent,
            principalComponent = sim2.schedule[1].principalComponent,
            totalUpdatedValue = sim2.installmentValue,
            paidValue = 0.0,
            remainingBalance = sim2.installmentValue,
            status = "ABERTO"
        )

        val inst2_3 = InstallmentEntity(
            loanId = loan2Id,
            clientId = c3Id,
            clientName = client3.fullName,
            installmentNumber = 3,
            totalInstallmentsInLoan = 3,
            dueDateTimestamp = sim2.schedule[2].dueDate,
            originalValue = sim2.installmentValue,
            interestComponent = sim2.schedule[2].interestComponent,
            principalComponent = sim2.schedule[2].principalComponent,
            totalUpdatedValue = sim2.installmentValue,
            paidValue = 0.0,
            remainingBalance = sim2.installmentValue,
            status = "ABERTO"
        )

        db.installmentDao().insertInstallments(listOf(inst2_1, inst2_2, inst2_3))

        // Collection attempt for Marcos Santos
        db.collectionDao().insertAttempt(
            CollectionAttemptEntity(
                clientId = c3Id,
                clientName = client3.fullName,
                loanId = loan2Id,
                installmentId = 1,
                contactType = "WHATSAPP",
                result = "PROMESSA_PAGAMENTO",
                promiseDateTimestamp = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 2) }.timeInMillis,
                notes = "Cliente informou que efetuará o pagamento da parcela com os encargos na próxima sexta-feira.",
                operatorName = "Cobrador de Campo"
            )
        )
    }
}
