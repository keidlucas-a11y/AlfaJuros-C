package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.PaymentEntity
import com.example.ui.theme.GoldPrimary
import com.example.util.FormatUtils

@Composable
fun ReceiptModal(
    payment: PaymentEntity,
    companyName: String = "AlfaJuros Soluções Financeiras",
    companyCnpj: String = "38.912.401/0001-88",
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = onDismiss,
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
            ) {
                Text("Fechar", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(
                    imageVector = Icons.Default.CheckCircle,
                    contentDescription = null,
                    tint = Color(0xFF10B981),
                    modifier = Modifier.size(28.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("RECIBO DE PAGAMENTO", fontWeight = FontWeight.Black, fontSize = 18.sp)
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .border(1.dp, GoldPrimary.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(12.dp))
                    .padding(16.dp)
            ) {
                Text(companyName, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = GoldPrimary)
                Text("CNPJ: $companyCnpj", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Nº Recibo: ${payment.receiptNumber}", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Text(FormatUtils.formatDateTime(payment.paymentTimestamp), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text("Recebemos de: ${payment.clientName}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text("A quantia de: ${FormatUtils.formatCurrency(payment.amountPaid)}", fontSize = 16.sp, fontWeight = FontWeight.Black, color = GoldPrimary)

                Spacer(modifier = Modifier.height(12.dp))

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(8.dp))
                        .padding(10.dp)
                ) {
                    Text("Detalhamento:", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text("• Principal: ${FormatUtils.formatCurrency(payment.principalPaid)}", fontSize = 12.sp)
                    if (payment.penaltyPaid > 0) {
                        Text("• Encargos/Multa: ${FormatUtils.formatCurrency(payment.penaltyPaid)}", fontSize = 12.sp)
                    }
                    if (payment.discountApplied > 0) {
                        Text("• Desconto concedido: ${FormatUtils.formatCurrency(payment.discountApplied)}", fontSize = 12.sp, color = Color(0xFF10B981))
                    }
                    Text("• Forma de Pagamento: ${payment.paymentMethod}", fontSize = 12.sp)
                    Text("• Operador: ${payment.operatorName}", fontSize = 12.sp)
                }

                Spacer(modifier = Modifier.height(16.dp))

                Text("Declaro que o pagamento acima foi recebido devidamente e quitado o valor correspondente.", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    )
}
