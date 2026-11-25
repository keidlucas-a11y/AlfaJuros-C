package com.example.util

import java.util.Calendar
import kotlin.math.max
import kotlin.math.pow

data class InstallmentSimulation(
    val number: Int,
    val dueDate: Long,
    val originalValue: Double,
    val interestComponent: Double,
    val principalComponent: Double,
    val balanceRemaining: Double
)

data class LoanSimulationResult(
    val requestedAmount: Double,
    val totalInterest: Double,
    val totalToPay: Double,
    val installmentValue: Double,
    val installmentsCount: Int,
    val cetAnnualPercent: Double,
    val schedule: List<InstallmentSimulation>
)

data class CalculationBreakdown(
    val dueDateTimestamp: Long,
    val currentDateTimestamp: Long,
    val daysOverdue: Int,
    val originalValue: Double,
    val dailyFeePerDay: Double,
    val accumulatedDailyPenalty: Double,
    val monthlyCyclesCount: Int,
    val monthlyInterestPercent: Double,
    val baseValueUsed: Double,
    val accumulatedMonthlyInterest: Double,
    val discountApplied: Double,
    val totalUpdatedValue: Double,
    val paidValueSoFar: Double,
    val remainingBalance: Double
)

object FinanceCalculator {

    fun calculateLoanSimulation(
        amount: Double,
        ratePercent: Double,
        interestType: String, // "SIMPLES", "COMPOSTO", "PRICE"
        installmentsCount: Int,
        periodicity: String, // "DIARIO", "SEMANAL", "QUINZENAL", "MENSAL"
        firstDueDateTimestamp: Long
    ): LoanSimulationResult {
        val safeAmount = max(1.0, amount)
        val safeCount = max(1, installmentsCount)
        val rate = ratePercent / 100.0

        var totalInterest = 0.0
        var totalToPay = 0.0
        var singleInstallmentVal = 0.0

        val scheduleList = mutableListOf<InstallmentSimulation>()

        when (interestType.uppercase()) {
            "PRICE" -> {
                if (rate > 0) {
                    val pmt = safeAmount * (rate * (1 + rate).pow(safeCount.toDouble())) /
                            ((1 + rate).pow(safeCount.toDouble()) - 1)
                    singleInstallmentVal = pmt
                    totalToPay = pmt * safeCount
                    totalInterest = totalToPay - safeAmount
                } else {
                    singleInstallmentVal = safeAmount / safeCount
                    totalToPay = safeAmount
                    totalInterest = 0.0
                }

                var currentBalance = safeAmount
                var currentDate = firstDueDateTimestamp

                for (i in 1..safeCount) {
                    val interestComp = currentBalance * rate
                    val principalComp = singleInstallmentVal - interestComp
                    currentBalance = max(0.0, currentBalance - principalComp)

                    scheduleList.add(
                        InstallmentSimulation(
                            number = i,
                            dueDate = currentDate,
                            originalValue = singleInstallmentVal,
                            interestComponent = interestComp,
                            principalComponent = principalComp,
                            balanceRemaining = currentBalance
                        )
                    )
                    currentDate = addPeriodicity(currentDate, periodicity)
                }
            }

            "COMPOSTO" -> {
                totalToPay = safeAmount * (1 + rate).pow(safeCount.toDouble())
                totalInterest = totalToPay - safeAmount
                singleInstallmentVal = totalToPay / safeCount

                var currentDate = firstDueDateTimestamp
                val principalPerInst = safeAmount / safeCount
                val interestPerInst = totalInterest / safeCount

                for (i in 1..safeCount) {
                    scheduleList.add(
                        InstallmentSimulation(
                            number = i,
                            dueDate = currentDate,
                            originalValue = singleInstallmentVal,
                            interestComponent = interestPerInst,
                            principalComponent = principalPerInst,
                            balanceRemaining = max(0.0, totalToPay - (singleInstallmentVal * i))
                        )
                    )
                    currentDate = addPeriodicity(currentDate, periodicity)
                }
            }

            else -> { // "SIMPLES" default
                totalInterest = safeAmount * rate * safeCount
                totalToPay = safeAmount + totalInterest
                singleInstallmentVal = totalToPay / safeCount

                var currentDate = firstDueDateTimestamp
                val principalPerInst = safeAmount / safeCount
                val interestPerInst = totalInterest / safeCount

                for (i in 1..safeCount) {
                    scheduleList.add(
                        InstallmentSimulation(
                            number = i,
                            dueDate = currentDate,
                            originalValue = singleInstallmentVal,
                            interestComponent = interestPerInst,
                            principalComponent = principalPerInst,
                            balanceRemaining = max(0.0, totalToPay - (singleInstallmentVal * i))
                        )
                    )
                    currentDate = addPeriodicity(currentDate, periodicity)
                }
            }
        }

        val annualMultiplier = when (periodicity.uppercase()) {
            "DIARIO" -> 365
            "SEMANAL" -> 52
            "QUINZENAL" -> 24
            else -> 12
        }
        val cetAnnual = ratePercent * annualMultiplier

        return LoanSimulationResult(
            requestedAmount = safeAmount,
            totalInterest = totalInterest,
            totalToPay = totalToPay,
            installmentValue = singleInstallmentVal,
            installmentsCount = safeCount,
            cetAnnualPercent = cetAnnual,
            schedule = scheduleList
        )
    }

    fun calculateOverdueBreakdown(
        dueDateTimestamp: Long,
        currentDateTimestamp: Long = System.currentTimeMillis(),
        originalValue: Double,
        paidValueSoFar: Double = 0.0,
        dailyFeePerDay: Double = 10.0,
        applyDailyFee: Boolean = true,
        monthlyInterestPercent: Double = 35.0,
        applyMonthlyInterest: Boolean = true,
        monthlyCycleDays: Int = 30,
        interestBaseType: String = "VALOR_ORIGINAL", // "VALOR_ORIGINAL" or "SALDO_RESTANTE"
        discountApplied: Double = 0.0
    ): CalculationBreakdown {
        val diffMillis = max(0L, currentDateTimestamp - dueDateTimestamp)
        val daysOverdue = if (currentDateTimestamp > dueDateTimestamp) {
            (diffMillis / (1000 * 60 * 60 * 24)).toInt()
        } else {
            0
        }

        val accumulatedDailyPenalty = if (applyDailyFee && daysOverdue > 0) {
            daysOverdue * dailyFeePerDay
        } else {
            0.0
        }

        val monthlyCyclesCount = if (applyMonthlyInterest && daysOverdue >= monthlyCycleDays) {
            daysOverdue / max(1, monthlyCycleDays)
        } else {
            0
        }

        val baseValueUsed = if (interestBaseType == "SALDO_RESTANTE") {
            max(0.0, originalValue - paidValueSoFar)
        } else {
            originalValue
        }

        val accumulatedMonthlyInterest = if (monthlyCyclesCount > 0) {
            monthlyCyclesCount * (baseValueUsed * (monthlyInterestPercent / 100.0))
        } else {
            0.0
        }

        val totalUpdatedValue = max(
            0.0,
            originalValue + accumulatedDailyPenalty + accumulatedMonthlyInterest - discountApplied
        )

        val remainingBalance = max(0.0, totalUpdatedValue - paidValueSoFar)

        return CalculationBreakdown(
            dueDateTimestamp = dueDateTimestamp,
            currentDateTimestamp = currentDateTimestamp,
            daysOverdue = daysOverdue,
            originalValue = originalValue,
            dailyFeePerDay = dailyFeePerDay,
            accumulatedDailyPenalty = accumulatedDailyPenalty,
            monthlyCyclesCount = monthlyCyclesCount,
            monthlyInterestPercent = monthlyInterestPercent,
            baseValueUsed = baseValueUsed,
            accumulatedMonthlyInterest = accumulatedMonthlyInterest,
            discountApplied = discountApplied,
            totalUpdatedValue = totalUpdatedValue,
            paidValueSoFar = paidValueSoFar,
            remainingBalance = remainingBalance
        )
    }

    private fun addPeriodicity(startTimestamp: Long, periodicity: String): Long {
        val cal = Calendar.getInstance()
        cal.timeInMillis = startTimestamp
        when (periodicity.uppercase()) {
            "DIARIO" -> cal.add(Calendar.DAY_OF_YEAR, 1)
            "SEMANAL" -> cal.add(Calendar.DAY_OF_YEAR, 7)
            "QUINZENAL" -> cal.add(Calendar.DAY_OF_YEAR, 15)
            "MENSAL" -> cal.add(Calendar.MONTH, 1)
            else -> cal.add(Calendar.MONTH, 1)
        }
        return cal.timeInMillis
    }
}
