package com.example.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun ConfirmDialog(
    title: String,
    message: String,
    confirmButtonText: String = "Confirmar",
    cancelButtonText: String = "Cancelar",
    requireReason: Boolean = false,
    reasonLabel: String = "Motivo da ação",
    isDanger: Boolean = true,
    onConfirm: (reason: String) -> Unit,
    onDismiss: () -> Unit
) {
    var reasonText by remember { mutableStateOf("") }
    var showError by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(text = title, fontWeight = FontWeight.Bold, fontSize = 18.sp)
        },
        text = {
            Column(modifier = Modifier.fillMaxWidth()) {
                Text(text = message, fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                if (requireReason) {
                    Spacer(modifier = Modifier.height(12.dp))
                    OutlinedTextField(
                        value = reasonText,
                        onValueChange = {
                            reasonText = it
                            showError = false
                        },
                        label = { Text(reasonLabel) },
                        isError = showError,
                        supportingText = if (showError) {
                            { Text("É necessário informar o motivo.", color = MaterialTheme.colorScheme.error) }
                        } else null,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(8.dp)
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (requireReason && reasonText.isBlank()) {
                        showError = true
                    } else {
                        onConfirm(reasonText)
                        onDismiss()
                    }
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (isDanger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
                )
            ) {
                Text(
                    text = confirmButtonText,
                    color = if (isDanger) Color.White else Color.Black,
                    fontWeight = FontWeight.Bold
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text(cancelButtonText)
            }
        }
    )
}
