package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.Search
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
import com.example.ui.theme.*
import com.example.util.CalculationBreakdown
import com.example.util.FinanceCalculator
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InstallmentsScreen(
    installments: List<InstallmentEntity>,
    loans: List<LoanEntity>,
    onRegisterPaymentForInstallment: (InstallmentEntity) -> Unit
) {
    var searchQuery by remember { mutableStateOf("") }
    var selectedStatusFilter by remember { mutableStateOf("TODOS") }
    var selectedBreakdownInstallment by remember { mutableStateOf<InstallmentEntity?>(null) }

    val filteredInstallments = installments.filter { inst ->
        val matchesSearch = inst.clientName.contains(searchQuery, ignoreCase = true)
        val matchesStatus = when (selectedStatusFilter) {
            "ABERTO" -> inst.status == "ABERTO"
            "ATRASADO" -> inst.status == "ATRASADO"
            "PAGO" -> inst.status == "PAGO"
            "PARCIAL" -> inst.status == "PARCIAL"
            else -> true
        }
        matchesSearch && matchesStatus
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text("CRONOGRAMA GERAL DE PARCELAS", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)

        Spacer(modifier = Modifier.height(12.dp))

        // Search Bar
        OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            placeholder = { Text("Buscar parcela por cliente...") },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = GoldPrimary) },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(12.dp)
        )

        Spacer(modifier = Modifier.height(12.dp))

        // Status Filter Chips
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            FilterChip(
                selected = selectedStatusFilter == "TODOS",
                onClick = { selectedStatusFilter = "TODOS" },
                label = { Text("Todos") }
            )
            FilterChip(
                selected = selectedStatusFilter == "ABERTO",
                onClick = { selectedStatusFilter = "ABERTO" },
                label = { Text("Em Aberto") }
            )
            FilterChip(
                selected = selectedStatusFilter == "ATRASADO",
                onClick = { selectedStatusFilter = "ATRASADO" },
                label = { Text("Atrasadas") }
            )
            FilterChip(
                selected = selectedStatusFilter == "PAGO",
                onClick = { selectedStatusFilter = "PAGO" },
                label = { Text("Pagas") }
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        if (filteredInstallments.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Nenhuma parcela encontrada.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(filteredInstallments) { inst ->
                    val loan = loans.find { it.id == inst.loanId }
                    InstallmentCardItem(
                        installment = inst,
                        contractNumber = loan?.contractNumber ?: "FC-2026",
                        onShowBreakdown = { selectedBreakdownInstallment = inst },
                        onPay = { onRegisterPaymentForInstallment(inst) }
                    )
                }
            }
        }
    }

    // Modal de Cálculo Detalhado
    if (selectedBreakdownInstallment != null) {
        val inst = selectedBreakdownInstallment!!
        val loan = loans.find { it.id == inst.loanId }

        val breakdown = FinanceCalculator.calculateOverdueBreakdown(
            dueDateTimestamp = inst.dueDateTimestamp,
            currentDateTimestamp = System.currentTimeMillis(),
            originalValue = inst.originalValue,
            paidValueSoFar = inst.paidValue,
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
}

@Composable
fun InstallmentCardItem(
    installment: InstallmentEntity,
    contractNumber: String,
    onShowBreakdown: () -> Unit,
    onPay: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    InstallmentStatusBadge(status = installment.status)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Parc. ${installment.installmentNumber}/${installment.totalInstallmentsInLoan} • $contractNumber",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )
                }

                Text(
                    text = "Vence: ${FormatUtils.formatDate(installment.dueDateTimestamp)}",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Spacer(modifier = Modifier.height(6.dp))

            Text(
                text = installment.clientName,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
                color = MaterialTheme.colorScheme.onSurface
            )

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text("Valor Original", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(FormatUtils.formatCurrency(installment.originalValue), fontWeight = FontWeight.Medium, fontSize = 12.sp)
                }
                Column {
                    Text("Total Atualizado", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(FormatUtils.formatCurrency(installment.totalUpdatedValue), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Saldo Devedor", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(
                        text = FormatUtils.formatCurrency(installment.remainingBalance),
                        fontWeight = FontWeight.Black,
                        color = if (installment.status == "ATRASADO") StatusOverdue else StatusOpen,
                        fontSize = 14.sp
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton(onClick = onShowBreakdown) {
                    Icon(Icons.Default.Calculate, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Ver cálculo detalhado", fontSize = 11.sp, color = GoldPrimary, fontWeight = FontWeight.Bold)
                }

                if (installment.status != "PAGO") {
                    Button(
                        onClick = onPay,
                        shape = RoundedCornerShape(8.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
                    ) {
                        Icon(Icons.Default.Payments, contentDescription = null, tint = Color.Black, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("PAGAR", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun InstallmentStatusBadge(status: String) {
    val (color, symbol, label) = when (status.uppercase()) {
        "PAGO" -> Triple(StatusPaid, "🟢", "Pago")
        "ATRASADO" -> Triple(StatusOverdue, "🔴", "Atrasado")
        "PARCIAL" -> Triple(StatusPartial, "🔵", "Parcial")
        "CANCELADO" -> Triple(StatusCancelled, "⚫", "Cancelado")
        else -> Triple(StatusOpen, "🟡", "Em Aberto")
    }

    Box(
        modifier = Modifier
            .background(color.copy(alpha = 0.15f), RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp)
    ) {
        Text(text = "$symbol $label", color = color, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}
