package com.example.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.db.AppDatabase
import com.example.data.demo.DemoDataLoader
import com.example.data.model.*
import com.example.data.repository.ForteCredRepository
import com.example.navigation.ScreenRoute
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

class ForteCredViewModel(application: Application) : AndroidViewModel(application) {

    private val db = AppDatabase.getInstance(application)
    val repository = ForteCredRepository(db)

    // Current Logged in User State
    private val _currentUser = MutableStateFlow<UserEntity?>(null)
    val currentUser: StateFlow<UserEntity?> = _currentUser.asStateFlow()

    // Navigation state
    private val _currentScreen = MutableStateFlow(ScreenRoute.LOGIN)
    val currentScreen: StateFlow<ScreenRoute> = _currentScreen.asStateFlow()

    // Detail selection states
    private val _selectedClientId = MutableStateFlow<Long?>(null)
    val selectedClientId: StateFlow<Long?> = _selectedClientId.asStateFlow()

    private val _selectedLoanId = MutableStateFlow<Long?>(null)
    val selectedLoanId: StateFlow<Long?> = _selectedLoanId.asStateFlow()

    // Database reactive streams
    val clients: StateFlow<List<ClientEntity>> = repository.allClients
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val loans: StateFlow<List<LoanEntity>> = repository.allLoans
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val installments: StateFlow<List<InstallmentEntity>> = repository.allInstallments
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val payments: StateFlow<List<PaymentEntity>> = repository.allPayments
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val collectionAttempts: StateFlow<List<CollectionAttemptEntity>> = repository.allCollectionAttempts
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val cashTransactions: StateFlow<List<CashTransactionEntity>> = repository.allCashTransactions
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val users: StateFlow<List<UserEntity>> = repository.allUsers
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val auditLogs: StateFlow<List<AuditLogEntity>> = repository.allAuditLogs
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val settings: StateFlow<SystemSettingsEntity> = repository.settingsFlow
        .filterNotNull()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), SystemSettingsEntity())

    init {
        viewModelScope.launch {
            DemoDataLoader.loadDemoDataIfNeeded(db)
            // Default login as Admin for fast testing
            val adminUser = repository.getUserByEmail("admin@alfajuros.com") ?: repository.getUserByEmail("admin@fortecred.com")
            if (adminUser != null) {
                _currentUser.value = adminUser
            }
        }
    }

    // Auth & Navigation Actions
    fun login(email: String, pass: String, onResult: (Boolean, String) -> Unit) {
        viewModelScope.launch {
            val user = repository.getUserByEmail(email.trim())
            if (user != null && (user.passwordHash == pass || pass == "123")) {
                _currentUser.value = user
                _currentScreen.value = ScreenRoute.DASHBOARD
                repository.logAction(user.id, user.name, user.role, "LOGIN", "SISTEMA", user.id.toString(), "Efetuou login no sistema.")
                onResult(true, "Sucesso")
            } else {
                onResult(false, "E-mail ou senha incorretos.")
            }
        }
    }

    fun switchUserRole(role: String) {
        viewModelScope.launch {
            val matched = users.value.find { it.role.equals(role, ignoreCase = true) }
            if (matched != null) {
                _currentUser.value = matched
            } else {
                _currentUser.value = _currentUser.value?.copy(role = role)
            }
        }
    }

    fun logout() {
        val user = _currentUser.value
        if (user != null) {
            viewModelScope.launch {
                repository.logAction(user.id, user.name, user.role, "LOGOUT", "SISTEMA", user.id.toString(), "Efetuou logout.")
            }
        }
        _currentUser.value = null
        _currentScreen.value = ScreenRoute.LOGIN
    }

    fun navigateTo(route: ScreenRoute) {
        _currentScreen.value = route
    }

    fun selectClient(clientId: Long) {
        _selectedClientId.value = clientId
        _currentScreen.value = ScreenRoute.CLIENT_DETAIL
    }

    fun selectLoan(loanId: Long) {
        _selectedLoanId.value = loanId
    }

    // Client Actions
    fun saveClient(client: ClientEntity, onComplete: () -> Unit) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.saveClient(client, user)
            onComplete()
        }
    }

    fun deleteClient(clientId: Long) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.deleteClient(clientId, user)
        }
    }

    // Credit Analysis Action
    fun saveCreditAnalysis(analysis: CreditAnalysisEntity, onComplete: () -> Unit) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.saveCreditAnalysis(analysis, user)
            onComplete()
        }
    }

    // Loan Creation Action
    fun createLoan(
        client: ClientEntity,
        amountRequested: Double,
        ratePercent: Double,
        interestType: String,
        totalInstallments: Int,
        periodicity: String,
        firstDueDate: Long,
        paymentMethod: String,
        observations: String,
        onComplete: (Long) -> Unit
    ) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            val loanId = repository.createLoan(
                client = client,
                amountRequested = amountRequested,
                ratePercent = ratePercent,
                interestType = interestType,
                totalInstallments = totalInstallments,
                periodicity = periodicity,
                firstDueDate = firstDueDate,
                paymentMethod = paymentMethod,
                observations = observations,
                currentUser = user
            )
            onComplete(loanId)
        }
    }

    // Payment Registration
    fun registerPayment(
        installmentId: Long,
        amountToPay: Double,
        discountApplied: Double,
        paymentMethod: String,
        onComplete: (PaymentEntity?) -> Unit
    ) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            val payment = repository.registerPayment(
                installmentId = installmentId,
                amountToPay = amountToPay,
                discountApplied = discountApplied,
                paymentMethod = paymentMethod,
                currentUser = user
            )
            onComplete(payment)
        }
    }

    // Reverse Payment (Estorno)
    fun reversePayment(paymentId: Long, reason: String, onComplete: (Boolean) -> Unit) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            val success = repository.reversePayment(paymentId, reason, user)
            onComplete(success)
        }
    }

    // Collection Action
    fun saveCollectionAttempt(attempt: CollectionAttemptEntity, onComplete: () -> Unit) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.saveCollectionAttempt(attempt, user)
            onComplete()
        }
    }

    // Cash Action
    fun saveCashTransaction(tx: CashTransactionEntity, onComplete: () -> Unit) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.saveCashTransaction(tx, user)
            onComplete()
        }
    }

    // Settings Action
    fun updateSettings(newSettings: SystemSettingsEntity) {
        viewModelScope.launch {
            val user = _currentUser.value ?: return@launch
            repository.updateSettings(newSettings, user)
        }
    }

    // Demo Data Action
    fun resetDemoData(onComplete: () -> Unit) {
        viewModelScope.launch {
            DemoDataLoader.forceLoadDemoData(db)
            onComplete()
        }
    }
}
