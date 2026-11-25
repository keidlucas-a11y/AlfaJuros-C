package com.example.navigation

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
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
import com.example.ui.ForteCredViewModel
import com.example.ui.components.ForteCredLogo
import com.example.ui.screens.*
import com.example.ui.theme.GoldPrimary
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ForteCredNavigation(viewModel: ForteCredViewModel) {
    val currentUser by viewModel.currentUser.collectAsState()
    val currentScreen by viewModel.currentScreen.collectAsState()
    val selectedClientId by viewModel.selectedClientId.collectAsState()
    val selectedLoanId by viewModel.selectedLoanId.collectAsState()

    val clients by viewModel.clients.collectAsState()
    val loans by viewModel.loans.collectAsState()
    val installments by viewModel.installments.collectAsState()
    val payments by viewModel.payments.collectAsState()
    val collectionAttempts by viewModel.collectionAttempts.collectAsState()
    val cashTransactions by viewModel.cashTransactions.collectAsState()
    val users by viewModel.users.collectAsState()
    val auditLogs by viewModel.auditLogs.collectAsState()
    val settings by viewModel.settings.collectAsState()

    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val coroutineScope = rememberCoroutineScope()

    if (currentUser == null || currentScreen == ScreenRoute.LOGIN) {
        LoginScreen(
            onLoginClick = { email, pass, onResult ->
                viewModel.login(email, pass, onResult)
            }
        )
        return
    }

    val primaryRoutes = ScreenRoute.values().filter { it.isMainTab }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = MaterialTheme.colorScheme.surface,
                drawerContentColor = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.width(300.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxHeight()
                        .padding(16.dp)
                ) {
                    ForteCredLogo(iconSize = 36.dp, textSize = 20f)
                    Spacer(modifier = Modifier.height(16.dp))

                    Text(
                        text = "PAINEL PRINCIPAL DE CONTROLE",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = GoldPrimary
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        primaryRoutes.forEach { route ->
                            NavigationDrawerItem(
                                icon = { Icon(route.icon, contentDescription = null) },
                                label = { Text(route.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) },
                                selected = currentScreen == route,
                                onClick = {
                                    viewModel.navigateTo(route)
                                    coroutineScope.launch { drawerState.close() }
                                },
                                colors = NavigationDrawerItemDefaults.colors(
                                    selectedContainerColor = GoldPrimary,
                                    selectedIconColor = Color.Black,
                                    selectedTextColor = Color.Black
                                ),
                                shape = RoundedCornerShape(10.dp)
                            )
                        }
                    }

                    HorizontalDivider(modifier = Modifier.padding(vertical = 12.dp))

                    // User info & Logout
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text(currentUser?.name ?: "Usuário", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            Text(currentUser?.role ?: "Admin", fontSize = 11.sp, color = GoldPrimary)
                        }

                        IconButton(onClick = { viewModel.logout() }) {
                            Icon(Icons.Default.Logout, contentDescription = "Sair", tint = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ForteCredLogo(iconSize = 28.dp, textSize = 16f)
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = { coroutineScope.launch { drawerState.open() } }) {
                            Icon(Icons.Default.Menu, contentDescription = "Menu Lateral")
                        }
                    },
                    actions = {
                        Box(
                            modifier = Modifier
                                .padding(end = 12.dp)
                                .background(GoldPrimary.copy(alpha = 0.15f), RoundedCornerShape(20.dp))
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = "${currentUser?.name} (${currentUser?.role})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = GoldPrimary
                            )
                        }
                    }
                )
            },
            bottomBar = {
                NavigationBar(
                    containerColor = MaterialTheme.colorScheme.surface,
                    tonalElevation = 8.dp
                ) {
                    val bottomTabRoutes = listOf(
                        ScreenRoute.DASHBOARD,
                        ScreenRoute.CLIENTS,
                        ScreenRoute.LOANS,
                        ScreenRoute.INADIMPLENCIA,
                        ScreenRoute.PAYMENTS
                    )

                    bottomTabRoutes.forEach { route ->
                        NavigationBarItem(
                            icon = { Icon(route.icon, contentDescription = route.title) },
                            label = { Text(route.title, fontSize = 10.sp) },
                            selected = currentScreen == route,
                            onClick = { viewModel.navigateTo(route) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = GoldPrimary,
                                selectedTextColor = GoldPrimary,
                                indicatorColor = GoldPrimary.copy(alpha = 0.2f)
                            )
                        )
                    }
                }
            }
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
            ) {
                when (currentScreen) {
                    ScreenRoute.DASHBOARD -> DashboardScreen(
                        loans = loans,
                        installments = installments,
                        payments = payments,
                        clients = clients,
                        cashTransactions = cashTransactions,
                        onNavigate = { route -> viewModel.navigateTo(route) },
                        onSelectClient = { id -> viewModel.selectClient(id) }
                    )
                    ScreenRoute.CLIENTS -> ClientsScreen(
                        clients = clients,
                        onSelectClient = { id -> viewModel.selectClient(id) },
                        onSaveClient = { c -> viewModel.saveClient(c) {} }
                    )
                    ScreenRoute.CLIENT_DETAIL -> ClientDetailScreen(
                        clientId = selectedClientId,
                        clients = clients,
                        loans = loans,
                        installments = installments,
                        payments = payments,
                        collectionAttempts = collectionAttempts,
                        onBack = { viewModel.navigateTo(ScreenRoute.CLIENTS) },
                        onOpenLoan = { loanId ->
                            viewModel.selectLoan(loanId)
                            viewModel.navigateTo(ScreenRoute.LOANS)
                        }
                    )
                    ScreenRoute.LOANS -> LoansScreen(
                        loans = loans,
                        clients = clients,
                        onSelectLoan = { id -> viewModel.selectLoan(id) },
                        onCreateLoan = { client, amount, rate, type, count, period, firstDue, method, obs, onComplete ->
                            viewModel.createLoan(client, amount, rate, type, count, period, firstDue, method, obs, onComplete)
                        }
                    )
                    ScreenRoute.CREDIT_ANALYSIS -> CreditAnalysisScreen(
                        clients = clients,
                        onSaveAnalysis = { analysis -> viewModel.saveCreditAnalysis(analysis) {} }
                    )
                    ScreenRoute.PAYMENTS -> PaymentsScreen(
                        payments = payments,
                        installments = installments,
                        onRegisterPayment = { instId, amount, discount, method, onComplete ->
                            viewModel.registerPayment(instId, amount, discount, method, onComplete)
                        },
                        onReversePayment = { pId, reason, onComplete ->
                            viewModel.reversePayment(pId, reason, onComplete)
                        }
                    )
                    ScreenRoute.INSTALLMENTS -> InstallmentsScreen(
                        installments = installments,
                        loans = loans,
                        onRegisterPaymentForInstallment = { inst ->
                            viewModel.navigateTo(ScreenRoute.PAYMENTS)
                        }
                    )
                    ScreenRoute.INADIMPLENCIA -> InadimplenciaScreen(
                        installments = installments,
                        loans = loans
                    )
                    ScreenRoute.COBRANCA -> CobrancaScreen(
                        collectionAttempts = collectionAttempts,
                        clients = clients,
                        onSaveAttempt = { attempt -> viewModel.saveCollectionAttempt(attempt) {} }
                    )
                    ScreenRoute.CASH_FLOW -> CashFlowScreen(
                        cashTransactions = cashTransactions,
                        onSaveTransaction = { tx -> viewModel.saveCashTransaction(tx) {} }
                    )
                    ScreenRoute.CONTRACTS -> ContractsScreen(
                        loans = loans,
                        settings = settings
                    )
                    ScreenRoute.REPORTS -> ReportsScreen(
                        auditLogs = auditLogs
                    )
                    ScreenRoute.SIMULATOR -> SimulatorScreen()
                    ScreenRoute.USERS -> UsersScreen(
                        users = users,
                        currentUserRole = currentUser?.role ?: "ADMIN",
                        onSwitchUserRole = { role -> viewModel.switchUserRole(role) }
                    )
                    ScreenRoute.SETTINGS -> SettingsScreen(
                        settings = settings,
                        onSaveSettings = { s -> viewModel.updateSettings(s) },
                        onResetDemoData = { viewModel.resetDemoData {} }
                    )
                    else -> DashboardScreen(
                        loans = loans,
                        installments = installments,
                        payments = payments,
                        clients = clients,
                        cashTransactions = cashTransactions,
                        onNavigate = { route -> viewModel.navigateTo(route) },
                        onSelectClient = { id -> viewModel.selectClient(id) }
                    )
                }
            }
        }
    }
}
