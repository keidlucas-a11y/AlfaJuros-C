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
import com.example.ui.theme.*
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClientsScreen(
    clients: List<ClientEntity>,
    onSelectClient: (Long) -> Unit,
    onSaveClient: (ClientEntity) -> Unit
) {
    var searchQuery by remember { mutableStateOf("") }
    var selectedRiskFilter by remember { mutableStateOf("TODOS") }
    var showAddDialog by remember { mutableStateOf(false) }

    val filteredClients = clients.filter { client ->
        val matchesSearch = client.fullName.contains(searchQuery, ignoreCase = true) ||
                client.cpf.contains(searchQuery) ||
                client.phone.contains(searchQuery)
        val matchesRisk = when (selectedRiskFilter) {
            "BAIXO" -> client.riskClass == "BAIXO"
            "MEDIO" -> client.riskClass == "MEDIO"
            "ALTO" -> client.riskClass == "ALTO"
            else -> true
        }
        matchesSearch && matchesRisk
    }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showAddDialog = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black) },
                text = { Text("Novo Cliente", color = Color.Black, fontWeight = FontWeight.Bold) },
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
                placeholder = { Text("Buscar cliente por Nome, CPF ou Telefone...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = GoldPrimary) },
                trailingIcon = {
                    if (searchQuery.isNotEmpty()) {
                        IconButton(onClick = { searchQuery = "" }) {
                            Icon(Icons.Default.Close, contentDescription = "Limpar")
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(12.dp)
            )

            Spacer(modifier = Modifier.height(12.dp))

            // Risk Filter Chips
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = selectedRiskFilter == "TODOS",
                    onClick = { selectedRiskFilter = "TODOS" },
                    label = { Text("Todos (${clients.size})") }
                )
                FilterChip(
                    selected = selectedRiskFilter == "BAIXO",
                    onClick = { selectedRiskFilter = "BAIXO" },
                    label = { Text("Baixo Risco") }
                )
                FilterChip(
                    selected = selectedRiskFilter == "MEDIO",
                    onClick = { selectedRiskFilter = "MEDIO" },
                    label = { Text("Médio Risco") }
                )
                FilterChip(
                    selected = selectedRiskFilter == "ALTO",
                    onClick = { selectedRiskFilter = "ALTO" },
                    label = { Text("Alto Risco") }
                )
            }

            Spacer(modifier = Modifier.height(16.dp))

            if (filteredClients.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "Nenhum cliente encontrado.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            } else {
                LazyListClients(
                    clients = filteredClients,
                    onSelectClient = onSelectClient
                )
            }
        }
    }

    if (showAddDialog) {
        AddClientModal(
            onDismiss = { showAddDialog = false },
            onSave = { newClient ->
                onSaveClient(newClient)
                showAddDialog = false
            }
        )
    }
}

@Composable
private fun LazyListClients(
    clients: List<ClientEntity>,
    onSelectClient: (Long) -> Unit
) {
    LazyColumn(
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        items(clients) { client ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onSelectClient(client.id) },
                shape = RoundedCornerShape(12.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = client.fullName,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            RiskBadge(risk = client.riskClass)
                        }

                        Spacer(modifier = Modifier.height(4.dp))

                        Text(
                            text = "CPF: ${FormatUtils.formatCpf(client.cpf)} • ${FormatUtils.formatPhone(client.phone)}",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )

                        Text(
                            text = "Renda: ${FormatUtils.formatCurrency(client.monthlyIncome)} • Limite: ${FormatUtils.formatCurrency(client.creditLimit)}",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = "Score ${client.internalScore}",
                            fontWeight = FontWeight.Black,
                            color = GoldPrimary,
                            fontSize = 13.sp
                        )
                        Icon(
                            imageVector = Icons.Default.ChevronRight,
                            contentDescription = "Ver detalhes",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun RiskBadge(risk: String) {
    val (color, label) = when (risk.uppercase()) {
        "BAIXO" -> StatusPaid to "Baixo Risco"
        "MEDIO" -> StatusOpen to "Médio Risco"
        else -> StatusOverdue to "Alto Risco"
    }

    Box(
        modifier = Modifier
            .background(color.copy(alpha = 0.15f), RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp)
    ) {
        Text(text = label, color = color, fontSize = 10.sp, fontWeight = FontWeight.Bold)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddClientModal(
    onDismiss: () -> Unit,
    onSave: (ClientEntity) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var cpf by remember { mutableStateOf("") }
    var rg by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var whatsapp by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var income by remember { mutableStateOf("3000") }
    var profession by remember { mutableStateOf("") }
    var street by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("São Paulo") }
    var riskClass by remember { mutableStateOf("BAIXO") }
    var limit by remember { mutableStateOf("5000") }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    if (name.isNotBlank() && cpf.isNotBlank()) {
                        onSave(
                            ClientEntity(
                                fullName = name,
                                cpf = cpf,
                                rg = rg,
                                phone = phone,
                                whatsapp = if (whatsapp.isBlank()) phone else whatsapp,
                                email = email,
                                monthlyIncome = income.toDoubleOrNull() ?: 0.0,
                                profession = profession,
                                street = street,
                                city = city,
                                riskClass = riskClass,
                                creditLimit = limit.toDoubleOrNull() ?: 5000.0,
                                internalScore = 750
                            )
                        )
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Cadastrar Cliente", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar")
            }
        },
        title = { Text("Cadastrar Novo Cliente", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nome Completo *") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = cpf,
                    onValueChange = { cpf = it },
                    label = { Text("CPF *") },
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Telefone") },
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = whatsapp,
                        onValueChange = { whatsapp = it },
                        label = { Text("WhatsApp") },
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("E-mail") },
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = income,
                        onValueChange = { income = it },
                        label = { Text("Renda Mensal (R$)") },
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = limit,
                        onValueChange = { limit = it },
                        label = { Text("Limite de Crédito") },
                        modifier = Modifier.weight(1f)
                    )
                }
                OutlinedTextField(
                    value = profession,
                    onValueChange = { profession = it },
                    label = { Text("Profissão") },
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = street,
                    onValueChange = { street = it },
                    label = { Text("Endereço / Rua") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    )
}
