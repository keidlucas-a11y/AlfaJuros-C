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
import com.example.data.model.InstallmentEntity
import com.example.data.model.PaymentEntity
import com.example.ui.components.ConfirmDialog
import com.example.ui.components.ReceiptModal
import com.example.ui.theme.*
import com.example.util.FormatUtils

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentsScreen(
    payments: List<PaymentEntity>,
    installments: List<InstallmentEntity>,
    onRegisterPayment: (
        installmentId: Long,
        amountToPay: Double,
        discountApplied: Double,
        paymentMethod: String,
        onComplete: (PaymentEntity?) -> Unit
    ) -> Unit,
    onReversePayment: (paymentId: Long, reason: String, onComplete: (Boolean) -> Unit) -> Unit
) {
    var searchQuery by remember { mutableStateOf("") }
    var showRegisterModal by remember { mutableStateOf(false) }
    var selectedPaymentForReceipt by remember { mutableStateOf<PaymentEntity?>(null) }
    var selectedPaymentForReverse by remember { mutableStateOf<PaymentEntity?>(null) }

    val filteredPayments = payments.filter { p ->
        p.clientName.contains(searchQuery, ignoreCase = true) ||
                p.receiptNumber.contains(searchQuery, ignoreCase = true)
    }

    Scaffold(
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { showRegisterModal = true },
                icon = { Icon(Icons.Default.Add, contentDescription = null, tint = Color.Black) },
                text = { Text("Registrar Pagamento", color = Color.Black, fontWeight = FontWeight.Bold) },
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
            Text("HISTÓRICO DE PAGAMENTOS & ESTORNOS", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)

            Spacer(modifier = Modifier.height(12.dp))

            // Search Bar
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                placeholder = { Text("Buscar recibo ou cliente...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = GoldPrimary) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(12.dp)
            )

            Spacer(modifier = Modifier.height(16.dp))

            if (filteredPayments.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("Nenhum pagamento registrado.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(filteredPayments) { payment ->
                        PaymentCardItem(
                            payment = payment,
                            onShowReceipt = { selectedPaymentForReceipt = payment },
                            onReverse = { selectedPaymentForReverse = payment }
                        )
                    }
                }
            }
        }
    }

    if (showRegisterModal) {
        RegisterPaymentModal(
            openInstallments = installments.filter { it.status != "PAGO" && it.status != "CANCELADO" },
            onDismiss = { showRegisterModal = false },
            onConfirm = { instId, amount, discount, method ->
                onRegisterPayment(instId, amount, discount, method) { p ->
                    showRegisterModal = false
                    if (p != null) {
                        selectedPaymentForReceipt = p
                    }
                }
            }
        )
    }

    if (selectedPaymentForReceipt != null) {
        ReceiptModal(
            payment = selectedPaymentForReceipt!!,
            onDismiss = { selectedPaymentForReceipt = null }
        )
    }

    if (selectedPaymentForReverse != null) {
        val p = selectedPaymentForReverse!!
        ConfirmDialog(
            title = "Estornar Pagamento ${p.receiptNumber}",
            message = "Atenção: O valor de ${FormatUtils.formatCurrency(p.amountPaid)} será estornado, o saldo do cliente será atualizado e o caixa sofrerá um lançamento de saída.",
            confirmButtonText = "CONFIRMAR ESTORNO",
            requireReason = true,
            reasonLabel = "Motivo do Estorno *",
            isDanger = true,
            onConfirm = { reason ->
                onReversePayment(p.id, reason) {
                    selectedPaymentForReverse = null
                }
            },
            onDismiss = { selectedPaymentForReverse = null }
        )
    }
}

@Composable
fun PaymentCardItem(
    payment: PaymentEntity,
    onShowReceipt: () -> Unit,
    onReverse: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (payment.isReversed) MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f) else MaterialTheme.colorScheme.surface
        )
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(payment.receiptNumber, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = GoldPrimary)
                    if (payment.isReversed) {
                        Spacer(modifier = Modifier.width(8.dp))
                        Box(
                            modifier = Modifier
                                .background(MaterialTheme.colorScheme.error.copy(alpha = 0.2f), RoundedCornerShape(4.dp))
                                .padding(horizontal = 6.dp, vertical = 2.dp)
                        ) {
                            Text("ESTORNADO", color = MaterialTheme.colorScheme.error, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }

                Text(FormatUtils.formatDateTime(payment.paymentTimestamp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            Spacer(modifier = Modifier.height(6.dp))

            Text("Cliente: ${payment.clientName}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text("Valor Pago: ${FormatUtils.formatCurrency(payment.amountPaid)} • Forma: ${payment.paymentMethod}", fontSize = 12.sp, color = StatusPaid, fontWeight = FontWeight.Bold)

            if (payment.isReversed) {
                Spacer(modifier = Modifier.height(6.dp))
                Text("Motivo do Estorno: ${payment.reverseReason} (por ${payment.reversedBy})", fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                TextButton(onClick = onShowReceipt) {
                    Icon(Icons.Default.Receipt, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Ver Recibo", fontSize = 12.sp, color = GoldPrimary)
                }

                if (!payment.isReversed) {
                    TextButton(onClick = onReverse) {
                        Icon(Icons.Default.Undo, contentDescription = null, tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Estornar", fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RegisterPaymentModal(
    openInstallments: List<InstallmentEntity>,
    onDismiss: () -> Unit,
    onConfirm: (installmentId: Long, amountToPay: Double, discountApplied: Double, paymentMethod: String) -> Unit
) {
    var selectedInstallment by remember { mutableStateOf(openInstallments.firstOrNull()) }
    var amountText by remember { mutableStateOf(selectedInstallment?.remainingBalance?.toString() ?: "0") }
    var discountText by remember { mutableStateOf("0") }
    var paymentMethod by remember { mutableStateOf("PIX") }

    LaunchedEffect(selectedInstallment) {
        if (selectedInstallment != null) {
            amountText = selectedInstallment!!.remainingBalance.toString()
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = {
                    val inst = selectedInstallment
                    val amount = amountText.toDoubleOrNull() ?: 0.0
                    val discount = discountText.toDoubleOrNull() ?: 0.0
                    if (inst != null && amount > 0) {
                        onConfirm(inst.id, amount, discount, paymentMethod)
                    }
                },
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Confirmar Pagamento & Gerar Recibo", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar") } },
        title = { Text("Registrar Pagamento", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Selecione a Parcela:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                if (openInstallments.isNotEmpty()) {
                    var expanded by remember { mutableStateOf(false) }
                    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }) {
                        OutlinedTextField(
                            value = selectedInstallment?.let { "${it.clientName} - Parc ${it.installmentNumber} (Saldo ${FormatUtils.formatCurrency(it.remainingBalance)})" } ?: "Selecione...",
                            onValueChange = {},
                            readOnly = true,
                            modifier = Modifier.fillMaxWidth().menuAnchor(),
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) }
                        )
                        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                            openInstallments.forEach { inst ->
                                DropdownMenuItem(
                                    text = { Text("${inst.clientName} • Parc ${inst.installmentNumber} • Saldo ${FormatUtils.formatCurrency(inst.remainingBalance)}") },
                                    onClick = {
                                        selectedInstallment = inst
                                        expanded = false
                                    }
                                )
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    label = { Text("Valor Pago (R$) *") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = discountText,
                    onValueChange = { discountText = it },
                    label = { Text("Desconto Concedido (R$)") },
                    modifier = Modifier.fillMaxWidth()
                )

                Text("Forma de Pagamento:", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    listOf("PIX", "DINHEIRO", "TRANSFERENCIA", "DEBITO", "CREDITO").forEach { method ->
                        FilterChip(
                            selected = paymentMethod == method,
                            onClick = { paymentMethod = method },
                            label = { Text(method, fontSize = 10.sp) }
                        )
                    }
                }
            }
        }
    )
}
