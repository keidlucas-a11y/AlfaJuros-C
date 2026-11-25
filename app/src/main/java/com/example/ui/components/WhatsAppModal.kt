package com.example.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.SendAndArchive
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WhatsAppModal(
    clientName: String,
    clientPhone: String,
    contractNumber: String,
    installmentValue: String,
    daysOverdue: Int = 0,
    receiptNumber: String = "",
    pixKey: String = "38.912.401/0001-88",
    onDismiss: () -> Unit
) {
    val context = LocalContext.current

    val tDueToday = "Olá $clientName, sua parcela no valor de $installmentValue do contrato $contractNumber vence hoje. Segue chave Pix para pagamento: $pixKey. Agradecemos a parceria!"
    val tOverdue = "Olá $clientName, identificamos que sua parcela no valor de $installmentValue referente ao contrato $contractNumber está com $daysOverdue dias de atraso. Evite novos encargos pagando hoje. Pix: $pixKey"
    val tReceipt = "Olá $clientName, confirmamos o recebimento do seu pagamento de $installmentValue referente ao contrato $contractNumber. Recibo nº $receiptNumber. Obrigado!"
    val tReminder = "Olá $clientName, passando para lembrar que sua parcela de $installmentValue do contrato $contractNumber vence em breve. Dúvidas estamos à disposição!"

    var selectedTemplateIndex by remember { mutableStateOf(if (daysOverdue > 0) 1 else 0) }
    var messageText by remember {
        mutableStateOf(
            when (selectedTemplateIndex) {
                0 -> tDueToday
                1 -> tOverdue
                2 -> tReceipt
                else -> tReminder
            }
        )
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    val url = FormatUtils.buildWhatsAppUrl(clientPhone, messageText)
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    try {
                        context.startActivity(intent)
                    } catch (e: Exception) {
                        // Fallback
                    }
                    onDismiss()
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF25D366))
            ) {
                Icon(Icons.Default.Send, contentDescription = null, tint = Color.White)
                Spacer(modifier = Modifier.width(8.dp))
                Text("Enviar WhatsApp", color = Color.White, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar")
            }
        },
        title = {
            Text("Enviar Mensagem WhatsApp", fontWeight = FontWeight.Bold, fontSize = 18.sp)
        },
        text = {
            Column(modifier = Modifier.fillMaxWidth()) {
                Text("Destinatário: $clientName (${FormatUtils.formatPhone(clientPhone)})", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                Spacer(modifier = Modifier.height(12.dp))

                Text("Selecione o modelo:", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    FilterChip(
                        selected = selectedTemplateIndex == 0,
                        onClick = { selectedTemplateIndex = 0; messageText = tDueToday },
                        label = { Text("Hoje", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = selectedTemplateIndex == 1,
                        onClick = { selectedTemplateIndex = 1; messageText = tOverdue },
                        label = { Text("Atraso", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = selectedTemplateIndex == 2,
                        onClick = { selectedTemplateIndex = 2; messageText = tReceipt },
                        label = { Text("Recibo", fontSize = 11.sp) }
                    )
                    FilterChip(
                        selected = selectedTemplateIndex == 3,
                        onClick = { selectedTemplateIndex = 3; messageText = tReminder },
                        label = { Text("Lembrete", fontSize = 11.sp) }
                    )
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedTextField(
                    value = messageText,
                    onValueChange = { messageText = it },
                    label = { Text("Conteúdo da mensagem") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(140.dp),
                    shape = RoundedCornerShape(10.dp)
                )
            }
        }
    )
}
