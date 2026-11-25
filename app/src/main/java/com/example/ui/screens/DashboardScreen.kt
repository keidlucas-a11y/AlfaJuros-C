package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.*
import com.example.navigation.ScreenRoute
import com.example.ui.components.StatCard
import com.example.ui.theme.*
import com.example.util.FormatUtils
import java.util.Calendar

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DashboardScreen(
    loans: List<LoanEntity>,
    installments: List<InstallmentEntity>,
    payments: List<PaymentEntity>,
    clients: List<ClientEntity>,
    cashTransactions: List<CashTransactionEntity>,
    onNavigate: (ScreenRoute) -> Unit,
    onSelectClient: (Long) -> Unit
) {
    // Financial Aggregate Calculations
    val totalEmprestado = loans.sumOf { it.amountReleased }
    val totalAComplicar = loans.sumOf { it.totalToPay }
    val totalRecebido = payments.filter { !it.isReversed }.sumOf { it.amountPaid }
    val totalAReceber = installments.filter { it.status == "ABERTO" || it.status == "PARCIAL" || it.status == "ATRASADO" }.sumOf { it.remainingBalance }

    val overdueInstallments = installments.filter { it.status == "ATRASADO" }
    val totalVencido = overdueInstallments.sumOf { it.remainingBalance }

    val activeLoansCount = loans.count { it.status == "ATIVO" || it.status == "EM_ATRASO" }
    val paidLoansCount = loans.count { it.status == "QUITADO" }
    val overdueLoansCount = loans.count { it.status == "EM_ATRASO" }

    // Cash balance
    val cashEntries = cashTransactions.filter { it.type == "ENTRADA" }.sumOf { it.amount }
    val cashExits = cashTransactions.filter { it.type == "SAIDA" }.sumOf { it.amount }
    val currentCashBalance = cashEntries - cashExits

    val totalJurosRecebidos = payments.filter { !it.isReversed }.sumOf { it.interestPaid + it.penaltyPaid }

    // Today's Summary
    val todayCal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
    }
    val todayStart = todayCal.timeInMillis
    val todayEnd = todayStart + (24 * 60 * 60 * 1000)

    val dueToday = installments.filter { it.dueDateTimestamp in todayStart until todayEnd && it.status != "PAGO" }
    val receivedToday = payments.filter { !it.isReversed && it.paymentTimestamp in todayStart until todayEnd }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        // Top Banner / Quick Action Bar
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "AÇÕES RÁPIDAS DE GESTÃO",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = GoldPrimary
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = { onNavigate(ScreenRoute.LOANS) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Novo Empréstimo", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }

                        Button(
                            onClick = { onNavigate(ScreenRoute.CLIENTS) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                        ) {
                            Icon(Icons.Default.PersonAdd, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Novo Cliente", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }

                        Button(
                            onClick = { onNavigate(ScreenRoute.PAYMENTS) },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                        ) {
                            Icon(Icons.Default.Payments, contentDescription = null, tint = StatusPaid, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Pagamento", color = MaterialTheme.colorScheme.onSurface, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }
                    }
                }
            }
        }

        // Primary KPI Cards
        item {
            Text("INDICADORES FINANCEIROS CHAVE", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(modifier = Modifier.height(8.dp))

            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                maxItemsInEachRow = 2
            ) {
                StatCard(
                    title = "Total Emprestado",
                    value = FormatUtils.formatCurrency(totalEmprestado),
                    icon = Icons.Default.MonetizationOn,
                    badgeText = "${loans.size} Contratos",
                    modifier = Modifier.weight(1f)
                )

                StatCard(
                    title = "Total Recebido",
                    value = FormatUtils.formatCurrency(totalRecebido),
                    icon = Icons.Default.Savings,
                    badgeText = "Quitados",
                    badgeColor = StatusPaid,
                    accentColor = StatusPaid,
                    modifier = Modifier.weight(1f)
                )

                StatCard(
                    title = "Saldo a Receber",
                    value = FormatUtils.formatCurrency(totalAReceber),
                    icon = Icons.Default.AccountBalance,
                    badgeText = "$activeLoansCount Ativos",
                    badgeColor = StatusOpen,
                    accentColor = StatusOpen,
                    modifier = Modifier.weight(1f)
                )

                StatCard(
                    title = "Total Vencido / Atrasado",
                    value = FormatUtils.formatCurrency(totalVencido),
                    icon = Icons.Default.Warning,
                    badgeText = "${overdueInstallments.size} Parcelas",
                    badgeColor = StatusOverdue,
                    accentColor = StatusOverdue,
                    modifier = Modifier.weight(1f)
                )

                StatCard(
                    title = "Saldo em Caixa",
                    value = FormatUtils.formatCurrency(currentCashBalance),
                    icon = Icons.Default.AccountBalanceWallet,
                    badgeText = "Disponível",
                    badgeColor = GoldPrimary,
                    modifier = Modifier.weight(1f)
                )

                StatCard(
                    title = "Juros & Multas Recebidas",
                    value = FormatUtils.formatCurrency(totalJurosRecebidos),
                    icon = Icons.Default.TrendingUp,
                    badgeText = "Lucro Recebido",
                    badgeColor = StatusPaid,
                    accentColor = StatusPaid,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        // Resumo de Hoje
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "RESUMO DE HOJE",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = GoldPrimary
                        )
                        Text(
                            text = FormatUtils.formatDate(System.currentTimeMillis()),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceAround
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${dueToday.size}", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = StatusOpen)
                            Text("Vencem Hoje", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${overdueInstallments.size}", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = StatusOverdue)
                            Text("Atrasadas", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${receivedToday.size}", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = StatusPaid)
                            Text("Recebidos Hoje", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${clients.size}", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = GoldPrimary)
                            Text("Clientes", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }

        // Critical Alerts / Overdue Installments Carousel
        if (overdueInstallments.isNotEmpty()) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("ALERTAS DE COBRANÇA URGENTE", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = StatusOverdue)
                    TextButton(onClick = { onNavigate(ScreenRoute.INADIMPLENCIA) }) {
                        Text("Ver Todos", fontSize = 12.sp, color = GoldPrimary)
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(overdueInstallments.take(5)) { inst ->
                        Card(
                            modifier = Modifier
                                .width(280.dp)
                                .clickable { onNavigate(ScreenRoute.INADIMPLENCIA) },
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(inst.clientName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Box(
                                        modifier = Modifier
                                            .background(StatusOverdue.copy(alpha = 0.2f), RoundedCornerShape(4.dp))
                                            .padding(horizontal = 6.dp, vertical = 2.dp)
                                    ) {
                                        Text("ATRASADA", color = StatusOverdue, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                Text("Parcela ${inst.installmentNumber} • Venceu em: ${FormatUtils.formatDate(inst.dueDateTimestamp)}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Spacer(modifier = Modifier.height(8.dp))
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(FormatUtils.formatCurrency(inst.remainingBalance), fontWeight = FontWeight.Black, color = StatusOverdue, fontSize = 15.sp)
                                    Text("Cobrar", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = GoldPrimary)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
