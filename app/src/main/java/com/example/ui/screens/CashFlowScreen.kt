package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.CashTransactionEntity
import com.example.ui.components.StatCard
import com.example.ui.theme.*
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CashFlowScreen(
    cashTransactions: List<CashTransactionEntity>,
    onSaveTransaction: (CashTransactionEntity) -> Unit
) {
    var showAddModal by remember { mutableStateOf(false) }

    val totalEntradas = cashTransactions.filter { it.type == "ENTRADA" }.sumOf { it.amount }
    val totalSaidas = cashTransactions.filter { it.type == "SAIDA" }.sumOf { it.amount }
    val saldoAtual = totalEntradas - totalSaidas

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showAddModal = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black) },
                text = { Text("Lançar no Caixa", color = Color.Black, fontWeight = FontWeight.Bold) },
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
            Text("FLUXO DE CAIXA & FINANCEIRO", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
            Spacer(modifier = Modifier.height(16.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                StatCard(
                    title = "Total Entradas",
                    value = FormatUtils.formatCurrency(totalEntradas),
                    icon = Icons.Default.ArrowUpward,
                    accentColor = StatusPaid,
                    modifier = Modifier.weight(1f)
                )
                StatCard(
                    title = "Total Saídas",
                    value = FormatUtils.formatCurrency(totalSaidas),
                    icon = Icons.Default.ArrowDownward,
                    accentColor = StatusOverdue,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Card(
                modifier = Modifier.fillMaxWidth(),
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
                    Text("SALDO ATUAL EM CAIXA", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(FormatUtils.formatCurrency(saldoAtual), fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Text("HISTÓRICO DE TRANSAÇÕES", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(modifier = Modifier.height(8.dp))

            if (cashTransactions.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Nenhuma transação no caixa.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(cashTransactions) { tx ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tx.description, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("Categoria: ${tx.category} • ${FormatUtils.formatDateTime(tx.timestamp)}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }

                                Text(
                                    text = "${if (tx.type == "ENTRADA") "+" else "-"} ${FormatUtils.formatCurrency(tx.amount)}",
                                    fontWeight = FontWeight.Black,
                                    color = if (tx.type == "ENTRADA") StatusPaid else StatusOverdue,
                                    fontSize = 14.sp
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddModal) {
        AddCashTransactionModal(
            onDismiss = { showAddModal = false },
            onSave = { tx ->
                onSaveTransaction(tx)
                showAddModal = false
            }
        )
    }
}

@Composable
fun AddCashTransactionModal(
    onDismiss: () -> Unit,
    onSave: (CashTransactionEntity) -> Unit
) {
    var type by remember { mutableStateOf("ENTRADA") }
    var category by remember { mutableStateOf("DESPESA") }
    var amountText by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    val amount = amountText.toDoubleOrNull() ?: 0.0
                    if (amount > 0 && description.isNotBlank()) {
                        onSave(
                            CashTransactionEntity(
                                type = type,
                                category = category,
                                amount = amount,
                                description = description,
                                operatorName = "Operador"
                            )
                        )
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Confirmar Lançamento", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        title = { Text("Novo Lançamento de Caixa", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = type == "ENTRADA",
                        onClick = { type = "ENTRADA" },
                        label = { Text("ENTRADA (+)") }
                    )
                    FilterChip(
                        selected = type == "SAIDA",
                        onClick = { type = "SAIDA" },
                        label = { Text("SAÍDA (-)") }
                    )
                }

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    label = { Text("Valor (R$) *") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Descrição / Histórico *") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    )
}
