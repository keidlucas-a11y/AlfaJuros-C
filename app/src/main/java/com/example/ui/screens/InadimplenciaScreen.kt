package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.InstallmentEntity
import com.example.data.model.LoanEntity
import com.example.ui.components.CalculationModal
import com.example.ui.components.WhatsAppModal
import com.example.ui.theme.*
import com.example.util.FinanceCalculator
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InadimplenciaScreen(
    installments: List<InstallmentEntity>,
    loans: List<LoanEntity>
) {
    var selectedBucket by remember { mutableStateOf("TODOS") }
    var selectedBreakdownInstallment by remember { mutableStateOf<InstallmentEntity?>(null) }
    var selectedWhatsAppInstallment by remember { mutableStateOf<InstallmentEntity?>(null) }

    val overdueList = installments.filter { it.status == "ATRASADO" }

    val filteredList = overdueList.filter { inst ->
        val loan = loans.find { it.id == inst.loanId }
        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            originalValue = inst.originalValue,
            dailyFeePerDay = loan?.dailyPenaltyFee ?: 10.0,
            monthlyInterestPercent = loan?.monthlyOverdueInterestPercent ?: 35.0,
            monthlyCycleDays = loan?.monthlyCycleDays ?: 30
        )
        val days = breakdown.daysOverdue

        when (selectedBucket) {
            "1-7" -> days in 1..7
            "8-30" -> days in 8..30
            "31-60" -> days in 31..60
            "61-90" -> days in 61..90
            "90+" -> days > 90
            else -> true
        }
    }

    val totalInadimplente = overdueList.sumOf { it.remainingBalance }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text("CENTRAL DE INADIMPLÊNCIA", fontWeight = FontWeight.Black, fontSize = 18.sp, color = StatusOverdue)
                Text("${overdueList.size} parcelas com pagamento atrasado", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            Box(
                modifier = Modifier
                    .background(StatusOverdue.copy(alpha = 0.15f), RoundedCornerShape(8.dp))
                    .padding(horizontal = 10.dp, vertical = 6.dp)
            ) {
                Text(FormatUtils.formatCurrency(totalInadimplente), fontWeight = FontWeight.Black, color = StatusOverdue, fontSize = 14.sp)
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Delay Bucket Filter Chips
        ScrollableTabRow(
            selectedTabIndex = when (selectedBucket) {
                "1-7" -> 1
                "8-30" -> 2
                "31-60" -> 3
                "61-90" -> 4
                "90+" -> 5
                else -> 0
            },
            edgePadding = 0.dp,
            containerColor = MaterialTheme.colorScheme.surface
        ) {
            Tab(selected = selectedBucket == "TODOS", onClick = { selectedBucket = "TODOS" }, text = { Text("Todos", fontSize = 12.sp) })
            Tab(selected = selectedBucket == "1-7", onClick = { selectedBucket = "1-7" }, text = { Text("1-7 dias", fontSize = 12.sp) })
            Tab(selected = selectedBucket == "8-30", onClick = { selectedBucket = "8-30" }, text = { Text("8-30 dias", fontSize = 12.sp) })
            Tab(selected = selectedBucket == "31-60", onClick = { selectedBucket = "31-60" }, text = { Text("31-60 dias", fontSize = 12.sp) })
            Tab(selected = selectedBucket == "61-90", onClick = { selectedBucket = "61-90" }, text = { Text("61-90 dias", fontSize = 12.sp) })
            Tab(selected = selectedBucket == "90+", onClick = { selectedBucket = "90+" }, text = { Text(">90 dias", fontSize = 12.sp) })
        }

        Spacer(modifier = Modifier.height(16.dp))

        if (filteredList.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Nenhuma parcela nesta faixa de atraso.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(filteredList) { inst ->
                    val loan = loans.find { it.id == inst.loanId }
                    val breakdown = FinanceCalculator.calculateOverdueBreakdown(
                        dueDateTimestamp = inst.dueDateTimestamp,
                        originalValue = inst.originalValue,
                        dailyFeePerDay = loan?.dailyPenaltyFee ?: 10.0,
                        monthlyInterestPercent = loan?.monthlyOverdueInterestPercent ?: 35.0,
                        monthlyCycleDays = loan?.monthlyCycleDays ?: 30,
                        discountApplied = inst.discountValue
                    )

                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(inst.clientName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Box(
                                    modifier = Modifier
                                        .background(StatusOverdue.copy(alpha = 0.2f), RoundedCornerShape(6.dp))
                                        .padding(horizontal = 8.dp, vertical = 3.dp)
                                ) {
                                    Text("${breakdown.daysOverdue} DIAS EM ATRASO", color = StatusOverdue, fontSize = 11.sp, fontWeight = FontWeight.Black)
                                }
                            }

                            Spacer(modifier = Modifier.height(6.dp))

                            Text("Contrato: ${loan?.contractNumber ?: "FC-2026"} • Parcela ${inst.installmentNumber}/${inst.totalInstallmentsInLoan}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("Venceu em: ${FormatUtils.formatDate(inst.dueDateTimestamp)}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                            Spacer(modifier = Modifier.height(10.dp))

                            // Breakdown summary
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(8.dp))
                                    .padding(10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column {
                                    Text("Multa Diária (R$10/d)", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(FormatUtils.formatCurrency(breakdown.accumulatedDailyPenalty), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = StatusOverdue)
                                }
                                Column {
                                    Text("Juros Mensal (35%)", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(FormatUtils.formatCurrency(breakdown.accumulatedMonthlyInterest), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = StatusOverdue)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text("Total Atualizado", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(FormatUtils.formatCurrency(breakdown.totalUpdatedValue), fontSize = 14.sp, fontWeight = FontWeight.Black, color = StatusOverdue)
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                TextButton(onClick = { selectedBreakdownInstallment = inst }) {
                                    Icon(Icons.Default.Calculate, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Memória de Cálculo", fontSize = 11.sp, color = GoldPrimary)
                                }

                                Button(
                                    onClick = { selectedWhatsAppInstallment = inst },
                                    shape = RoundedCornerShape(8.dp),
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF25D366))
                                ) {
                                    Icon(Icons.Default.Send, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Notificar WhatsApp", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (selectedBreakdownInstallment != null) {
        val inst = selectedBreakdownInstallment!!
        val loan = loans.find { it.id == inst.loanId }
        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            originalValue = inst.originalValue,
            dailyFeePerDay = loan?.dailyPenaltyFee ?: 10.0,
            monthlyInterestPercent = loan?.monthlyOverdueInterestPercent ?: 35.0,
            monthlyCycleDays = loan?.monthlyCycleDays ?: 30,
            discountApplied = inst.discountValue
        )
        CalculationModal(
            breakdown = breakdown,
            clientName = inst.clientName,
            installmentNumber = inst.installmentNumber,
            onDismiss = { selectedBreakdownInstallment = null }
        )
    }

    if (selectedWhatsAppInstallment != null) {
        val inst = selectedWhatsAppInstallment!!
        val loan = loans.find { it.id == inst.loanId }
        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            originalValue = inst.originalValue,
            dailyFeePerDay = loan?.dailyPenaltyFee ?: 10.0,
            monthlyInterestPercent = loan?.monthlyOverdueInterestPercent ?: 35.0,
            monthlyCycleDays = loan?.monthlyCycleDays ?: 30
        )
        WhatsAppModal(
            clientName = inst.clientName,
            clientPhone = loan?.clientPhone ?: "11999998888",
            contractNumber = loan?.contractNumber ?: "FC-2026",
            installmentValue = FormatUtils.formatCurrency(breakdown.remainingBalance),
            daysOverdue = breakdown.daysOverdue,
            onDismiss = { selectedWhatsAppInstallment = null }
        )
    }
}
