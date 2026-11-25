package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.LoanEntity
import com.example.data.model.SystemSettingsEntity
import com.example.ui.theme.*
import com.example.util.FormatUtils

@Composable
fun ContractsScreen(
    loans: List<LoanEntity>,
    settings: SystemSettingsEntity
) {
    var selectedContractLoan by remember { mutableStateOf<LoanEntity?>(loans.firstOrNull()) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
    ) {
        Text("GESTÃO DE CONTRATOS & CLAUSULADO", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
        Spacer(modifier = Modifier.height(12.dp))

        if (loans.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("Nenhum contrato gerado ainda.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(loans) { loan ->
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
                            Column {
                                Text(loan.contractNumber, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = GoldPrimary)
                                Text("Cliente: ${loan.clientName}", fontSize = 13.sp)
                                Text("Valor: ${FormatUtils.formatCurrency(loan.amountReleased)} (${loan.totalInstallments}x de ${FormatUtils.formatCurrency(loan.installmentValue)})", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }

                            Button(
                                onClick = { selectedContractLoan = loan },
                                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                            ) {
                                Icon(Icons.Default.Description, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("Visualizar", color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }

    if (selectedContractLoan != null) {
        ContractViewerModal(
            loan = selectedContractLoan!!,
            settings = settings,
            onDismiss = { selectedContractLoan = null }
        )
    }
}

@Composable
fun ContractViewerModal(
    loan: LoanEntity,
    settings: SystemSettingsEntity,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            Button(
                onClick = onDismiss,
                colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
            ) {
                Text("Fechar", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        },
        title = {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Contrato ${loan.contractNumber}", fontWeight = FontWeight.Bold, fontSize = 16.sp)
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .border(1.dp, GoldPrimary.copy(alpha = 0.5f), RoundedCornerShape(8.dp))
                    .padding(16.dp)
            ) {
                Text(settings.companyName.uppercase(), fontWeight = FontWeight.Black, fontSize = 14.sp, color = GoldPrimary)
                Text("CNPJ: ${settings.companyCnpj} • Endereço: ${settings.companyAddress}", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp))

                Text("CONTRATO PARTICULAR DE EMPRÉSTIMO E CONFISSÃO DE DÍVIDA", fontWeight = FontWeight.Bold, fontSize = 12.sp)

                Spacer(modifier = Modifier.height(10.dp))

                Text("CREDORA: ${settings.companyName}, pessoa jurídica de direito privado inscrita no CNPJ sob o nº ${settings.companyCnpj}.", fontSize = 11.sp)
                Text("DEVEDOR: ${loan.clientName}, inscrito sob o CPF nº ${FormatUtils.formatCpf(loan.clientCpf)}.", fontSize = 11.sp)

                Spacer(modifier = Modifier.height(10.dp))

                Text("CLÁUSULA PRIMEIRA - DO OBJETO:", fontWeight = FontWeight.Bold, fontSize = 11.sp, color = GoldPrimary)
                Text("A CREDORA concede ao DEVEDOR o empréstimo da quantia líquida de ${FormatUtils.formatCurrency(loan.amountReleased)}, para pagamento em ${loan.totalInstallments} parcelas de ${FormatUtils.formatCurrency(loan.installmentValue)} com periodicidade ${loan.periodicity.lowercase()}.", fontSize = 11.sp)

                Spacer(modifier = Modifier.height(10.dp))

                Text("CLÁUSULA SEGUNDA - DOS ENCARGOS POR ATRASO:", fontWeight = FontWeight.Bold, fontSize = 11.sp, color = GoldPrimary)
                Text("Em caso de não pagamento no vencimento, incidirá multa diária de ${FormatUtils.formatCurrency(loan.dailyPenaltyFee)} por dia de atraso e juros moratórios de ${loan.monthlyOverdueInterestPercent}% ao mês calculados a cada período de 30 dias.", fontSize = 11.sp)

                Spacer(modifier = Modifier.height(16.dp))

                Text("São Paulo/SP, ${FormatUtils.formatDate(loan.contractTimestamp)}.", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)

                Spacer(modifier = Modifier.height(24.dp))

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                    Column(horizontalAlignment = Alignment.CenterVertically) {
                        HorizontalDivider(modifier = Modifier.width(120.dp))
                        Text(settings.companyName, fontSize = 10.sp)
                    }
                    Column(horizontalAlignment = Alignment.CenterVertically) {
                        HorizontalDivider(modifier = Modifier.width(120.dp))
                        Text(loan.clientName, fontSize = 10.sp)
                    }
                }
            }
        }
    )
}
