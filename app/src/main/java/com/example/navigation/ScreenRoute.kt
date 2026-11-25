package com.example.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.ui.graphics.vector.ImageVector

enum class ScreenRoute(
    val title: String,
    val icon: ImageVector,
    val isMainTab: Boolean = true
) {
    DASHBOARD("Dashboard", Icons.Default.Dashboard),
    CLIENTS("Clientes", Icons.Default.People),
    LOANS("Empréstimos", Icons.Default.AttachMoney),
    CREDIT_ANALYSIS("Análise de Crédito", Icons.Default.Analytics),
    PAYMENTS("Pagamentos", Icons.Default.Payments),
    INSTALLMENTS("Parcelas", Icons.Default.CalendarMonth),
    INADIMPLENCIA("Inadimplência", Icons.Default.Warning),
    COBRANCA("Cobranças", Icons.Default.PhoneCallback),
    CASH_FLOW("Caixa", Icons.Default.AccountBalanceWallet),
    CONTRACTS("Contratos", Icons.Default.Description),
    REPORTS("Relatórios", Icons.Default.BarChart),
    SIMULATOR("Simulador", Icons.Default.Calculate),
    USERS("Usuários", Icons.Default.AdminPanelSettings),
    SETTINGS("Configurações", Icons.Default.Settings),
    
    // Secondary / Detail Routes
    LOGIN("Login", Icons.Default.Lock, isMainTab = false),
    CLIENT_DETAIL("Perfil do Cliente", Icons.Default.Person, isMainTab = false)
}
