package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.ui.theme.*
import com.example.util.FinanceCalculator
import com.example.util.FormatUtils
import java.util.Calendar

@Composable
fun SimulatorScreen() {
    var amountText by remember { mutableStateOf("10000") }
    var rateText by remember { mutableStateOf("5.0") }
    var interestType by remember { mutableStateOf("SIMPLES") }
    var installmentsText by remember { mutableStateOf("10") }
    var periodicity by remember { mutableStateOf("MENSAL") }

    val amountVal = amountText.toDoubleOrNull() ?: 1000.0
    val rateVal = rateText.toDoubleOrNull() ?: 5.0
    val countVal = installmentsText.toIntOrNull() ?: 10

    val simulation = remember(amountVal, rateVal, interestType, countVal, periodicity) {
        FinanceCalculator.calculateLoanSimulation(
            amount = amountVal,
            ratePercent = rateVal,
            interestType = interestType,
            installmentsCount = countVal,
            periodicity = periodicity,
            firstDueDateTimestamp = Calendar.getInstance().apply { add(Calendar.MONTH, 1) }.timeInMillis
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Calculate, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(28.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text("SIMULADOR FINANCEIRO DE EMPRÉSTIMOS", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("PARÂMETROS DA SIMULAÇÃO", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = GoldPrimary)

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
                        label = { Text("Taxa de Juros (%)") },
                        modifier = Modifier.weight(1f)
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = installmentsText,
                        onValueChange = { installmentsText = it },
                        label = { Text("Nº de Parcelas") },
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = periodicity,
                        onValueChange = { periodicity = it },
                        label = { Text("Periodicidade") },
                        modifier = Modifier.weight(1f)
                    )
                }

                Text("Sistema de Juros:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("SIMPLES", "COMPOSTOS", "PRICE").forEach { mode ->
                        FilterChip(
                            selected = interestType == mode,
                            onClick = { interestType = mode },
                            label = { Text(mode) }
                        )
                    }
                }
            }
        }

        // Output Summary Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("RESULTADO ESTIMADO", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = GoldPrimary)

                Text("• Valor por Parcela: ${FormatUtils.formatCurrency(simulation.installmentValue)}", fontSize = 16.sp, fontWeight = FontWeight.Black)
                Text("• Total de Juros: ${FormatUtils.formatCurrency(simulation.totalInterest)}", fontSize = 14.sp, color = StatusPaid, fontWeight = FontWeight.Bold)
                Text("• Total Geral a Pagar: ${FormatUtils.formatCurrency(simulation.totalToPay)}", fontSize = 16.sp, color = StatusOpen, fontWeight = FontWeight.Black)
                Text("• CET Anual Estimado: ${String.format("%.2f", simulation.cetAnnualPercent)}%", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        // Schedule Breakdown Preview
        Text("CRONOGRAMA DE PARCELAS ESTIMADO", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            simulation.schedule.forEach { p ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(8.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Parcela ${p.number}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        Text("Vence: ${FormatUtils.formatDate(p.dueDateTimestamp)}", fontSize = 12.sp)
                        Text(FormatUtils.formatCurrency(p.value), fontWeight = FontWeight.Bold, color = GoldPrimary, fontSize = 13.sp)
                    }
                }
            }
        }
    }
}
