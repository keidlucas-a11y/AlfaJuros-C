package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.PhoneCallback
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.ClientEntity
import com.example.data.model.CollectionAttemptEntity
import com.example.ui.theme.*
import com.example.util.FormatUtils
import java.util.Calendar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CobrancaScreen(
    collectionAttempts: List<CollectionAttemptEntity>,
    clients: List<ClientEntity>,
    onSaveAttempt: (CollectionAttemptEntity) -> Unit
) {
    var showAddModal by remember { mutableStateOf(false) }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showAddModal = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black) },
                text = { Text("Nova Cobrança", color = Color.Black, fontWeight = FontWeight.Bold) },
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
            Text("CENTRAL DE REGISTRO DE COBRANÇAS", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
            Spacer(modifier = Modifier.height(16.dp))

            if (collectionAttempts.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Nenhuma tentativa de cobrança registrada.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(collectionAttempts) { attempt ->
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
                                    Text(attempt.clientName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    Text(FormatUtils.formatDateTime(attempt.timestamp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }

                                Spacer(modifier = Modifier.height(4.dp))

                                Text("Contato: ${attempt.contactType} • Operador: ${attempt.operatorName}", fontSize = 12.sp, color = GoldPrimary, fontWeight = FontWeight.SemiBold)
                                Text("Resultado: ${attempt.result}", fontSize = 12.sp, fontWeight = FontWeight.Bold)

                                if (attempt.promiseDateTimestamp > 0) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text("Promessa de Pagamento para: ${FormatUtils.formatDate(attempt.promiseDateTimestamp)}", color = StatusOpen, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                }

                                if (attempt.notes.isNotBlank()) {
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Text("Observações: ${attempt.notes}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showAddModal) {
        AddCollectionAttemptModal(
            clients = clients,
            onDismiss = { showAddModal = false },
            onSave = { attempt ->
                onSaveAttempt(attempt)
                showAddModal = false
            }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddCollectionAttemptModal(
    clients: List<ClientEntity>,
    onDismiss: () -> Unit,
    onSave: (CollectionAttemptEntity) -> Unit
) {
    var selectedClient by remember { mutableStateOf(clients.firstOrNull()) }
    var contactType by remember { mutableStateOf("WHATSAPP") }
    var result by remember { mutableStateOf("PROMESSA_PAGAMENTO") }
    var notes by remember { mutableStateOf("") }
    var hasPromiseDate by remember { mutableStateOf(true) }

    val promiseDate = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 3) }.timeInMillis

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    val client = selectedClient
                    if (client != null) {
                        onSave(
                            CollectionAttemptEntity(
                                clientId = client.id,
                                clientName = client.fullName,
                                contactType = contactType,
                                result = result,
                                promiseDateTimestamp = if (hasPromiseDate) promiseDate else 0,
                                notes = notes,
                                operatorName = "Cobrador"
                            )
                        )
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Salvar Cobrança", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        title = { Text("Registrar Contato de Cobrança", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Selecione o Cliente:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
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
                                    text = { Text(c.fullName) },
                                    onClick = { selectedClient = c; expanded = false }
                                )
                            }
                        }
                    }
                }

                Text("Meio de Contato:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    listOf("WHATSAPP", "LIGACAO", "VISITA", "EMAIL").forEach { type ->
                        FilterChip(
                            selected = contactType == type,
                            onClick = { contactType = type },
                            label = { Text(type, fontSize = 10.sp) }
                        )
                    }
                }

                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Observações / Detalhes") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    )
}
