package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.util.CalculationBreakdown
import com.example.util.FormatUtils

@Composable
fun CalculationModal(
    breakdown: CalculationBreakdown,
    clientName: String,
    installmentNumber: Int,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = onDismiss,
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
            ) {
                Text("Entendi", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Default.Calculate,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(24.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Memória de Cálculo",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Fechar")
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
            ) {
                Text(
                    text = "Cliente: $clientName • Parcela nº $installmentNumber",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(16.dp))

                // Dates & Delay Badge
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            MaterialTheme.colorScheme.surfaceVariant,
                            RoundedCornerShape(8.dp)
                        )
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Vencimento", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(FormatUtils.formatDate(breakdown.dueDateTimestamp), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                    Column {
                        Text("Data Atual", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(FormatUtils.formatDate(breakdown.currentDateTimestamp), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                    Box(
                        modifier = Modifier
                            .background(
                                if (breakdown.daysOverdue > 0) MaterialTheme.colorScheme.error.copy(alpha = 0.2f) else Color.DarkGray,
                                RoundedCornerShape(6.dp)
                            )
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Text(
                            text = "${breakdown.daysOverdue} dias atraso",
                            color = if (breakdown.daysOverdue > 0) MaterialTheme.colorScheme.error else Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp
                        )
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                // Itemized Breakdown List
                BreakdownRow("1. Valor Original da Parcela", FormatUtils.formatCurrency(breakdown.originalValue))

                BreakdownRow(
                    label = "2. Multa Diária (${breakdown.daysOverdue}d × ${FormatUtils.formatCurrency(breakdown.dailyFeePerDay)})",
                    value = "+ ${FormatUtils.formatCurrency(breakdown.accumulatedDailyPenalty)}",
                    isHighlight = breakdown.accumulatedDailyPenalty > 0,
                    valueColor = MaterialTheme.colorScheme.error
                )

                BreakdownRow(
                    label = "3. Juros Mensal (${breakdown.monthlyCyclesCount} mês(es) × ${breakdown.monthlyInterestPercent}%)",
                    value = "+ ${FormatUtils.formatCurrency(breakdown.accumulatedMonthlyInterest)}",
                    isHighlight = breakdown.accumulatedMonthlyInterest > 0,
                    valueColor = MaterialTheme.colorScheme.error
                )

                if (breakdown.discountApplied > 0) {
                    BreakdownRow(
                        label = "4. Desconto Aplicado",
                        value = "- ${FormatUtils.formatCurrency(breakdown.discountApplied)}",
                        valueColor = Color(0xFF10B981)
                    )
                }

                HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp))

                BreakdownRow(
                    label = "TOTAL ATUALIZADO",
                    value = FormatUtils.formatCurrency(breakdown.totalUpdatedValue),
                    isBold = true,
                    fontSize = 15
                )

                if (breakdown.paidValueSoFar > 0) {
                    BreakdownRow(
                        label = "(-) Valor Pago Anteriormente",
                        value = "- ${FormatUtils.formatCurrency(breakdown.paidValueSoFar)}",
                        valueColor = Color(0xFF10B981)
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f),
                            RoundedCornerShape(8.dp)
                        )
                        .padding(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "SALDO DEVEDOR RESTANTE",
                            fontWeight = FontWeight.Black,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                        Text(
                            text = FormatUtils.formatCurrency(breakdown.remainingBalance),
                            fontWeight = FontWeight.Black,
                            fontSize = 16.sp,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                    }
                }
            }
        }
    )
}

@Composable
private fun BreakdownRow(
    label: String,
    value: String,
    isBold: Boolean = false,
    isHighlight: Boolean = false,
    fontSize: Int = 13,
    valueColor: Color = MaterialTheme.colorScheme.onSurface
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            fontSize = fontSize.sp,
            fontWeight = if (isBold || isHighlight) FontWeight.Bold else FontWeight.Normal,
            color = if (isHighlight) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = value,
            fontSize = fontSize.sp,
            fontWeight = if (isBold || isHighlight) FontWeight.Bold else FontWeight.SemiBold,
            color = valueColor
        )
    }
}
