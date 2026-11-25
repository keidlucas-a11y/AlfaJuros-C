package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import com.example.ui.components.StatCard
import com.example.ui.components.WhatsAppModal
import com.example.ui.theme.*
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClientDetailScreen(
    clientId: Long?,
    clients: List<ClientEntity>,
    loans: List<LoanEntity>,
    installments: List<InstallmentEntity>,
    payments: List<PaymentEntity>,
    collectionAttempts: List<CollectionAttemptEntity>,
    onBack: () -> Unit,
    onOpenLoan: (Long) -> Unit
) {
    val client = clients.find { it.id == clientId } ?: clients.firstOrNull()
    if (client == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Cliente não encontrado.")
        }
        return
    }

    val clientLoans = loans.filter { it.clientId == client.id }
    val clientInstallments = installments.filter { it.clientId == client.id }
    val clientPayments = payments.filter { it.clientId == client.id && !it.isReversed }
    val clientCollections = collectionAttempts.filter { it.clientId == client.id }

    val totalEmprestado = clientLoans.sumOf { it.amountReleased }
    val totalPago = clientPayments.sumOf { it.amountPaid }
    val totalEmAberto = clientInstallments.filter { it.status == "ABERTO" || it.status == "PARCIAL" || it.status == "ATRASADO" }.sumOf { it.remainingBalance }
    val totalAtrasado = clientInstallments.filter { it.status == "ATRASADO" }.sumOf { it.remainingBalance }
    val totalJurosPagos = clientPayments.sumOf { it.interestPaid + it.penaltyPaid }

    var selectedTab by remember { mutableStateOf(0) }
    var showWhatsAppModal by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(client.fullName, fontWeight = FontWeight.Bold, fontSize = 18.sp) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Voltar")
                    }
                },
                actions = {
                    IconButton(onClick = { showWhatsAppModal = true }) {
                        Icon(Icons.Default.Send, contentDescription = "WhatsApp", tint = Color(0xFF25D366))
                    }
                }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            // Client Header Summary Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(
                                text = "CPF: ${FormatUtils.formatCpf(client.cpf)}",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                            Text(
                                text = "Tel: ${FormatUtils.formatPhone(client.phone)} • ${client.city}/${client.state}",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        Column(horizontalAlignment = Alignment.End) {
                            RiskBadge(risk = client.riskClass)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Score: ${client.internalScore}",
                                fontWeight = FontWeight.Black,
                                color = GoldPrimary,
                                fontSize = 12.sp
                            )
                        }
                    }
                }
            }

            // Tabs Selector
            ScrollableTabRow(
                selectedTabIndex = selectedTab,
                edgePadding = 16.dp,
                containerColor = MaterialTheme.colorScheme.surface
            ) {
                Tab(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    text = { Text("Resumo Financeiro", fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    text = { Text("Empréstimos (${clientLoans.size})", fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedTab == 2,
                    onClick = { selectedTab = 2 },
                    text = { Text("Pagamentos (${clientPayments.size})", fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedTab == 3,
                    onClick = { selectedTab = 3 },
                    text = { Text("Cobranças (${clientCollections.size})", fontSize = 12.sp) }
                )
                Tab(
                    selected = selectedTab == 4,
                    onClick = { selectedTab = 4 },
                    text = { Text("Dados Pessoais", fontSize = 12.sp) }
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 16.dp)
            ) {
                when (selectedTab) {
                    0 -> TabResumoFinanceiro(
                        totalEmprestado = totalEmprestado,
                        totalPago = totalPago,
                        totalEmAberto = totalEmAberto,
                        totalAtrasado = totalAtrasado,
                        totalJurosPagos = totalJurosPagos,
                        creditLimit = client.creditLimit,
                        monthlyIncome = client.monthlyIncome
                    )
                    1 -> TabEmprestimos(clientLoans = clientLoans, onOpenLoan = onOpenLoan)
                    2 -> TabPagamentos(clientPayments = clientPayments)
                    3 -> TabCobrancas(clientCollections = clientCollections)
                    4 -> TabDadosPessoais(client = client)
                }
            }
        }
    }

    if (showWhatsAppModal) {
        WhatsAppModal(
            clientName = client.fullName,
            clientPhone = client.phone,
            contractNumber = clientLoans.firstOrNull()?.contractNumber ?: "Geral",
            installmentValue = FormatUtils.formatCurrency(totalAtrasado.ifEmpty(totalEmAberto)),
            daysOverdue = if (totalAtrasado > 0) 10 else 0,
            onDismiss = { showWhatsAppModal = false }
        )
    }
}

private fun Double.ifEmpty(fallback: Double): Double = if (this > 0) this else fallback

@Composable
private fun TabResumoFinanceiro(
    totalEmprestado: Double,
    totalPago: Double,
    totalEmAberto: Double,
    totalAtrasado: Double,
    totalJurosPagos: Double,
    creditLimit: Double,
    monthlyIncome: Double
) {
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(vertical = 12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Total Emprestado",
                    value = FormatUtils.formatCurrency(totalEmprestado),
                    icon = Icons.Default.MonetizationOn,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Total Pago",
                    value = FormatUtils.formatCurrency(totalPago),
                    icon = Icons.Default.Savings,
                    accentColor = StatusPaid,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Saldo Em Aberto",
                    value = FormatUtils.formatCurrency(totalEmAberto),
                    icon = Icons.Default.AccountBalance,
                    accentColor = StatusOpen,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Saldo Atrasado",
                    value = FormatUtils.formatCurrency(totalAtrasado),
                    icon = Icons.Default.Warning,
                    accentColor = StatusOverdue,
                    modifier = Modifier.weight(1f)
                )
            }
        }

        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("Capacidade & Limite de Crédito", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Spacer(modifier = Modifier.height(8.dp))
                    Text("Renda Mensal Declarada: ${FormatUtils.formatCurrency(monthlyIncome)}", fontSize = 13.sp)
                    Text("Limite Pré-Aprovado: ${FormatUtils.formatCurrency(creditLimit)}", fontSize = 13.sp, color = GoldPrimary, fontWeight = FontWeight.Bold)
                    Text("Juros & Encargos já Pagos: ${FormatUtils.formatCurrency(totalJurosPagos)}", fontSize = 13.sp, color = StatusPaid)
                }
            }
        }
    }
}

@Composable
private fun TabEmprestimos(clientLoans: List<LoanEntity>, onOpenLoan: (Long) -> Unit) {
    if (clientLoans.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Nenhum empréstimo cadastrado para este cliente.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    } else {
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(vertical = 12.dp)
        ) {
            items(clientLoans) { loan ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(loan.contractNumber, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GoldPrimary)
                            StatusLoanBadge(status = loan.status)
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        Text("Valor Liberado: ${FormatUtils.formatCurrency(loan.amountReleased)}", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text("Total a Pagar: ${FormatUtils.formatCurrency(loan.totalToPay)} (${loan.totalInstallments}x de ${FormatUtils.formatCurrency(loan.installmentValue)})", fontSize = 12.sp)
                        Text("Saldo Devedor: ${FormatUtils.formatCurrency(loan.remainingBalance)}", fontSize = 12.sp, color = StatusOpen, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
fun StatusLoanBadge(status: String) {
    val (color, label) = when (status.uppercase()) {
        "QUITADO" -> StatusPaid to "QUITADO"
        "EM_ATRASO" -> StatusOverdue to "EM ATRASO"
        "CANCELADO" -> StatusCancelled to "CANCELADO"
        else -> StatusOpen to "ATIVO"
    }

    Box(
        modifier = Modifier
            .background(color.copy(alpha = 0.2f), RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(text = label, color = color, fontSize = 11.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun TabPagamentos(clientPayments: List<PaymentEntity>) {
    if (clientPayments.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Nenhum pagamento registrado.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    } else {
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(vertical = 12.dp)
        ) {
            items(clientPayments) { p ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Recibo ${p.receiptNumber}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(FormatUtils.formatDateTime(p.paymentTimestamp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("Forma: ${p.paymentMethod}", fontSize = 11.sp)
                        }

                        Text(FormatUtils.formatCurrency(p.amountPaid), fontWeight = FontWeight.Black, color = StatusPaid, fontSize = 16.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun TabCobrancas(clientCollections: List<CollectionAttemptEntity>) {
    if (clientCollections.isEmpty()) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Nenhum registro de cobrança.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    } else {
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(vertical = 12.dp)
        ) {
            items(clientCollections) { c ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("Contato via ${c.contactType}", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = GoldPrimary)
                            Text(FormatUtils.formatDateTime(c.timestamp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Text("Resultado: ${c.result}", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                        if (c.promiseDateTimestamp > 0) {
                            Text("Promessa de Pagamento: ${FormatUtils.formatDate(c.promiseDateTimestamp)}", color = StatusOpen, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                        if (c.notes.isNotBlank()) {
                            Text("Obs: ${c.notes}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TabDadosPessoais(client: ClientEntity) {
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(vertical = 12.dp)
    ) {
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("Dados Cadastrais Completo", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = GoldPrimary)
                    Spacer(modifier = Modifier.height(8.dp))
                    Text("Nome Completo: ${client.fullName}", fontSize = 13.sp)
                    Text("CPF: ${FormatUtils.formatCpf(client.cpf)}", fontSize = 13.sp)
                    Text("RG: ${client.rg}", fontSize = 13.sp)
                    Text("Profissão: ${client.profession}", fontSize = 13.sp)
                    Text("Mãe: ${client.motherName}", fontSize = 13.sp)
                    Text("Endereço: ${client.street}, ${client.number} - ${client.neighborhood}, ${client.city}/${client.state}", fontSize = 13.sp)
                    Text("E-mail: ${client.email}", fontSize = 13.sp)
                    Text("Banco: ${client.bankName} • Ag: ${client.agency} • Conta: ${client.account} • Pix: ${client.pixKey}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
