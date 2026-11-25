package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Analytics
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.ClientEntity
import com.example.data.model.CreditAnalysisEntity
import com.example.ui.theme.*
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreditAnalysisScreen(
    clients: List<ClientEntity>,
    onSaveAnalysis: (CreditAnalysisEntity) -> Unit
) {
    var selectedClient by remember { mutableStateOf(clients.firstOrNull()) }
    var incomeText by remember { mutableStateOf(selectedClient?.monthlyIncome?.toString() ?: "4500") }
    var debtsText by remember { mutableStateOf("500") }
    var requestedText by remember { mutableStateOf("6000") }

    val incomeVal = incomeText.toDoubleOrNull() ?: 1.0
    val debtsVal = debtsText.toDoubleOrNull() ?: 0.0
    val requestedVal = requestedText.toDoubleOrNull() ?: 0.0

    // Rule: Max installment <= 30% of net income
    val netIncome = Math.max(0.0, incomeVal - debtsVal)
    val maxInstallment30Percent = netIncome * 0.30
    val suggestedLimit = netIncome * 3.5

    val calculatedRisk = when {
        netIncome >= 5000 && (requestedVal <= suggestedLimit) -> "BAIXO"
        netIncome >= 2500 && (requestedVal <= suggestedLimit * 1.2) -> "MEDIO"
        else -> "ALTO"
    }

    val isApprovedByRule = requestedVal <= (suggestedLimit * 1.1)

    AlertDialog(
        onDismissRequest = {},
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        content = {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.background
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(20.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Analytics, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(28.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text("Módulo de Análise de Crédito", fontWeight = FontWeight.Black, fontSize = 20.sp)
                        }
                    }

                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("1. SELECIONE O CLIENTE & PARÂMETROS", fontWeight = FontWeight.Bold, color = GoldPrimary, fontSize = 12.sp)

                            if (clients.isNotEmpty()) {
                                var expanded by remember { mutableStateOf(false) }
                                ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }) {
                                    OutlinedTextField(
                                        value = selectedClient?.fullName ?: "Selecione...",
                                        onValueChange = {},
                                        readOnly = true,
                                        modifier = Modifier.fillMaxWidth().menuAnchor(),
                                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) }
                                    )
                                    ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                                        clients.forEach { c ->
                                            DropdownMenuItem(
                                                text = { Text("${c.fullName} - CPF ${c.cpf}") },
                                                onClick = {
                                                    selectedClient = c
                                                    incomeText = c.monthlyIncome.toString()
                                                    expanded = false
                                                }
                                            )
                                        }
                                    }
                                }
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = incomeText,
                                    onValueChange = { incomeText = it },
                                    label = { Text("Renda Mensal (R$)") },
                                    modifier = Modifier.weight(1f)
                                )
                                OutlinedTextField(
                                    value = debtsText,
                                    onValueChange = { debtsText = it },
                                    label = { Text("Dívidas Atuais (R$)") },
                                    modifier = Modifier.weight(1f)
                                )
                            }

                            OutlinedTextField(
                                value = requestedText,
                                onValueChange = { requestedText = it },
                                label = { Text("Valor Solicitado (R$)") },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }

                    // Calculation Results Card
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("2. PARECER DA REGRA FINANCEIRA (30%)", fontWeight = FontWeight.Bold, color = GoldPrimary, fontSize = 12.sp)

                            Text("• Renda Líquida Calculada: ${FormatUtils.formatCurrency(netIncome)}", fontSize = 13.sp)
                            Text("• Parcela Máxima Permitida (30%): ${FormatUtils.formatCurrency(maxInstallment30Percent)}", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            Text("• Limite Sugerido de Crédito: ${FormatUtils.formatCurrency(suggestedLimit)}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = GoldPrimary)

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Classificação do Risco:", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                RiskBadge(risk = calculatedRisk)
                            }
                        }
                    }

                    Button(
                        onClick = {
                            val client = selectedClient
                            if (client != null) {
                                onSaveAnalysis(
                                    CreditAnalysisEntity(
                                        clientId = client.id,
                                        clientName = client.fullName,
                                        monthlyIncome = incomeVal,
                                        currentDebts = debtsVal,
                                        requestedAmount = requestedVal,
                                        maxSuggestedInstallment = maxInstallment30Percent,
                                        suggestedCreditLimit = suggestedLimit,
                                        calculatedRiskClass = calculatedRisk,
                                        approvalStatus = if (isApprovedByRule) "APROVADO" else "RECUSADO",
                                        evaluatorName = "Gerente de Crédito"
                                    )
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
                    ) {
                        Text(
                            text = if (isApprovedByRule) "REGISTRAR APROVAÇÃO DE CRÉDITO" else "REGISTRAR COM RESSALVA",
                            color = Color.Black,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    )
}
