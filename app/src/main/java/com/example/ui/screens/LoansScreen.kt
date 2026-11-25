package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import com.example.data.model.ClientEntity
import com.example.data.model.LoanEntity
import com.example.ui.theme.*
import com.example.util.FinanceCalculator
import com.example.util.FormatUtils
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LoansScreen(
    loans: List<LoanEntity>,
    clients: List<ClientEntity>,
    onSelectLoan: (Long) -> Unit,
    onCreateLoan: (
        client: ClientEntity,
        amount: Double,
        rate: Double,
        interestType: String,
        installmentsCount: Int,
        periodicity: String,
        firstDueDate: Long,
        paymentMethod: String,
        observations: String,
        onComplete: (Long) -> Unit
    ) -> Unit
) {
    var searchQuery by remember { mutableStateOf("") }
    var selectedStatusFilter by remember { mutableStateOf("TODOS") }
    var showCreateModal by remember { mutableStateOf(false) }

    val filteredLoans = loans.filter { loan ->
        val matchesSearch = loan.contractNumber.contains(searchQuery, ignoreCase = true) ||
                loan.clientName.contains(searchQuery, ignoreCase = true) ||
                loan.clientCpf.contains(searchQuery)
        val matchesStatus = when (selectedStatusFilter) {
            "ATIVOS" -> loan.status == "ATIVO"
            "QUITADOS" -> loan.status == "QUITADO"
            "ATRASADOS" -> loan.status == "EM_ATRASO"
            else -> true
        }
        matchesSearch && matchesStatus
    }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showCreateModal = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black) },
                text = { Text("Novo Empréstimo", color = Color.Black, fontWeight = FontWeight.Bold) },
                containerColor = GoldPrimary
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp)
        ) {
            // Search Bar
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text("Buscar contrato, cliente ou CPF...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = GoldPrimary) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(12.dp)
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Status Filter Chips
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = selectedStatusFilter == "TODOS",
                    onClick = { selectedStatusFilter = "TODOS" },
                    label = { Text("Todos (${loans.size})") }
                )
                FilterChip(
                    selected = selectedStatusFilter == "ATIVOS",
                    onClick = { selectedStatusFilter = "ATIVOS" },
                    label = { Text("Ativos") }
                )
                FilterChip(
                    selected = selectedStatusFilter == "QUITADOS",
                    onClick = { selectedStatusFilter = "QUITADOS" },
                    label = { Text("Quitados") }
                )
                FilterChip(
                    selected = selectedStatusFilter == "ATRASADOS",
                    onClick = { selectedStatusFilter = "ATRASADOS" },
                    label = { Text("Em Atraso") }
                )
            }

            Spacer(modifier = Modifier.height(16.dp))

            if (filteredLoans.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Nenhum empréstimo encontrado.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(filteredLoans) { loan ->
                        LoanCardItem(loan = loan, onClick = { onSelectLoan(loan.id) })
                    }
                }
            }
        }
    }

    if (showCreateModal) {
        CreateLoanWizardModal(
            clients = clients,
            onDismiss = { showCreateModal = false },
            onCreateLoan = onCreateLoan
        )
    }
}

@Composable
fun LoanCardItem(loan: LoanEntity, onClick: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() },
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(loan.contractNumber, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GoldPrimary)
                    Spacer(modifier = Modifier.width(8.dp))
                    StatusLoanBadge(status = loan.status)
                }

                Text(FormatUtils.formatDate(loan.contractTimestamp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            Spacer(modifier = Modifier.height(6.dp))

            Text("Cliente: ${loan.clientName} (CPF: ${FormatUtils.formatCpf(loan.clientCpf)})", fontWeight = FontWeight.SemiBold, fontSize = 13.sp)

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text("Valor Liberado", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(FormatUtils.formatCurrency(loan.amountReleased), fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
                Column {
                    Text("Parcelas", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("${loan.totalInstallments}x de ${FormatUtils.formatCurrency(loan.installmentValue)}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Saldo Devedor", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(FormatUtils.formatCurrency(loan.remainingBalance), fontWeight = FontWeight.Black, color = StatusOpen, fontSize = 14.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateLoanWizardModal(
    clients: List<ClientEntity>,
    onDismiss: () -> Unit,
    onCreateLoan: (
        client: ClientEntity,
        amount: Double,
        rate: Double,
        interestType: String,
        installmentsCount: Int,
        periodicity: String,
        firstDueDate: Long,
        paymentMethod: String,
        observations: String,
        onComplete: (Long) -> Unit
    ) -> Unit
) {
    var selectedClient by remember { mutableStateOf(clients.firstOrNull()) }
    var amountText by remember { mutableStateOf("5000") }
    var rateText by remember { mutableStateOf("5.0") }
    var interestType by remember { mutableStateOf("SIMPLES") }
    var installmentsText by remember { mutableStateOf("5") }
    var periodicity by remember { mutableStateOf("MENSAL") }
    var paymentMethod by remember { mutableStateOf("PIX") }
    var observations by remember { mutableStateOf("") }

    val amountVal = amountText.toDoubleOrNull() ?: 1000.0
    val rateVal = rateText.toDoubleOrNull() ?: 5.0
    val countVal = installmentsText.toIntOrNull() ?: 5

    val firstDueDateTimestamp = Calendar.getInstance().apply { add(Calendar.MONTH, 1) }.timeInMillis

    val simulation = remember(amountVal, rateVal, interestType, countVal, periodicity) {
        FinanceCalculator.calculateLoanSimulation(
            amount = amountVal,
            ratePercent = rateVal,
            interestType = interestType,
            installmentsCount = countVal,
            periodicity = periodicity,
            firstDueDateTimestamp = firstDueDateTimestamp
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    val client = selectedClient
                    if (client != null && amountVal > 0) {
                        onCreateLoan(
                            client, amountVal, rateVal, interestType, countVal, periodicity, firstDueDateTimestamp, paymentMethod, observations
                        ) {
                            onDismiss()
                        }
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Confirmar & Gerar Empréstimo", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        title = { Text("Novo Empréstimo", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                // Client selector
                Text("Selecione o Cliente:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                if (clients.isNotEmpty()) {
                    var expanded by remember { mutableStateOf(false) }
                    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }) {
                        OutlinedTextField(
                            value = selectedClient?.fullName ?: "Selecione...",
                            onValueChange = {},
                            readOnly = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor(),
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) }
                        )
                        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                            clients.forEach { c ->
                                DropdownMenuItem(
                                    text = { Text("${c.fullName} (${c.cpf})") },
                                    onClick = { selectedClient = c; expanded = false }
                                )
                            }
                        }
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it },
                        label = { Text("Valor Liberado (R$)") },
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = rateText,
                        onValueChange = { rateText = it },
                        label = { Text("Taxa Juros (%)") },
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = installmentsText,
                        onValueChange = { installmentsText = it },
                        label = { Text("Nº Parcelas") },
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = periodicity,
                        onValueChange = { periodicity = it },
                        label = { Text("Periodicidade") },
                        modifier = Modifier.weight(1f)
                    )
                }

                // Live Simulation Summary
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(8.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text("RESUMO DA SIMULAÇÃO", fontWeight = FontWeight.Bold, fontSize = 11.sp, color = GoldPrimary)
                        Spacer(modifier = Modifier.height(4.dp))
                        Text("• Valor da Parcela: ${FormatUtils.formatCurrency(simulation.installmentValue)}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        Text("• Total de Juros: ${FormatUtils.formatCurrency(simulation.totalInterest)}", fontSize = 12.sp)
                        Text("• Total a Pagar: ${FormatUtils.formatCurrency(simulation.totalToPay)}", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = StatusOpen)
                        Text("• CET Anual Estimado: ${String.format("%.1f", simulation.cetAnnualPercent)}%", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    )
}
