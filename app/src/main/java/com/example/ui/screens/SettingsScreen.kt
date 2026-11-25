package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.model.SystemSettingsEntity
import com.example.ui.theme.*

@Composable
fun SettingsScreen(
    settings: SystemSettingsEntity,
    onSaveSettings: (SystemSettingsEntity) -> Unit,
    onResetDemoData: () -> Unit
) {
    var companyName by remember { mutableStateOf(settings.companyName) }
    var companyCnpj by remember { mutableStateOf(settings.companyCnpj) }
    var companyPhone by remember { mutableStateOf(settings.companyPhone) }
    var companyAddress by remember { mutableStateOf(settings.companyAddress) }
    var dailyPenalty by remember { mutableStateOf(settings.defaultDailyPenaltyFee.toString()) }
    var monthlyInterest by remember { mutableStateOf(settings.defaultMonthlyOverdueInterestPercent.toString()) }
    var saveSuccess by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Settings, contentDescription = null, tint = GoldPrimary, modifier = Modifier.size(28.dp))
            Spacer(modifier = Modifier.width(8.dp))
            Text("CONFIGURAÇÕES DO SISTEMA AlfaJuros", fontWeight = FontWeight.Black, fontSize = 18.sp, color = GoldPrimary)
        }

        if (saveSuccess) {
            Snackbar(
                action = { TextButton(onClick = { saveSuccess = false }) { Text("OK", color = GoldPrimary) } }
            ) {
                Text("Configurações salvas com sucesso!")
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("DADOS DA EMPRESA E CONTRATOS", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = GoldPrimary)

                OutlinedTextField(
                    value = companyName,
                    onValueChange = { companyName = it },
                    label = { Text("Nome da Empresa") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = companyCnpj,
                    onValueChange = { companyCnpj = it },
                    label = { Text("CNPJ") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = companyPhone,
                    onValueChange = { companyPhone = it },
                    label = { Text("Telefone / WhatsApp de Contato") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = companyAddress,
                    onValueChange = { companyAddress = it },
                    label = { Text("Endereço Comercial") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("PARÂMETROS DE JUROS & MULTAS PADRÃO", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = GoldPrimary)

                OutlinedTextField(
                    value = dailyPenalty,
                    onValueChange = { dailyPenalty = it },
                    label = { Text("Multa Diária Padrão (R$/dia por parcela atrasada)") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = monthlyInterest,
                    onValueChange = { monthlyInterest = it },
                    label = { Text("Juros de Atraso Mensal Padrão (% a cada 30 dias)") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        Button(
            onClick = {
                val newSettings = settings.copy(
                    companyName = companyName,
                    companyCnpj = companyCnpj,
                    companyPhone = companyPhone,
                    companyAddress = companyAddress,
                    defaultDailyPenaltyFee = dailyPenalty.toDoubleOrNull() ?: 10.0,
                    defaultMonthlyOverdueInterestPercent = monthlyInterest.toDoubleOrNull() ?: 35.0
                )
                onSaveSettings(newSettings)
                saveSuccess = true
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary)
        ) {
            Text("SALVAR CONFIGURAÇÕES", color = Color.Black, fontWeight = FontWeight.Bold)
        }

        Spacer(modifier = Modifier.height(16.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("RESERVA / DEMONSTRAÇÃO", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
                Text("Restaurar dados de teste padrão (Clientes, Empréstimos, Parcelas atrasadas e Caixa).", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)

                Button(
                    onClick = onResetDemoData,
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Recarregar Dados de Demonstração", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }
        }
    }
}
