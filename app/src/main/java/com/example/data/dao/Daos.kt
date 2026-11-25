package com.example.data.dao

import androidx.room.*
import com.example.data.model.*
import kotlinx.coroutines.flow.Flow

@Dao
interface UserDao {
    @Query("SELECT * FROM users ORDER BY name ASC")
    fun getAllUsers(): Flow<List<UserEntity>>

    @Query("SELECT * FROM users WHERE email = :email LIMIT 1")
    suspend fun getUserByEmail(email: String): UserEntity?

    @Query("SELECT * FROM users WHERE id = :id LIMIT 1")
    suspend fun getUserById(id: Long): UserEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertUser(user: UserEntity): Long

    @Update
    suspend fun updateUser(user: UserEntity)

    @Delete
    suspend fun deleteUser(user: UserEntity)
}

@Dao
interface AuditDao {
    @Query("SELECT * FROM audit_logs ORDER BY timestamp DESC")
    fun getAllAuditLogs(): Flow<List<AuditLogEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLog(log: AuditLogEntity)
}

@Dao
interface ClientDao {
    @Query("SELECT * FROM clients WHERE active = 1 ORDER BY fullName ASC")
    fun getAllClients(): Flow<List<ClientEntity>>

    @Query("SELECT * FROM clients WHERE id = :id LIMIT 1")
    suspend fun getClientById(id: Long): ClientEntity?

    @Query("SELECT * FROM clients WHERE cpf = :cpf LIMIT 1")
    suspend fun getClientByCpf(cpf: String): ClientEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertClient(client: ClientEntity): Long

    @Update
    suspend fun updateClient(client: ClientEntity)

    @Query("UPDATE clients SET active = 0 WHERE id = :id")
    suspend fun softDeleteClient(id: Long)

    // References & Documents
    @Query("SELECT * FROM client_references WHERE clientId = :clientId")
    fun getReferencesForClient(clientId: Long): Flow<List<ClientReferenceEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertReference(ref: ClientReferenceEntity)

    @Query("SELECT * FROM client_documents WHERE clientId = :clientId ORDER BY uploadTimestamp DESC")
    fun getDocumentsForClient(clientId: Long): Flow<List<ClientDocumentEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDocument(doc: ClientDocumentEntity)
}

@Dao
interface CreditAnalysisDao {
    @Query("SELECT * FROM credit_analyses ORDER BY evaluationTimestamp DESC")
    fun getAllAnalyses(): Flow<List<CreditAnalysisEntity>>

    @Query("SELECT * FROM credit_analyses WHERE clientId = :clientId ORDER BY evaluationTimestamp DESC")
    fun getAnalysesForClient(clientId: Long): Flow<List<CreditAnalysisEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAnalysis(analysis: CreditAnalysisEntity): Long
}

@Dao
interface LoanDao {
    @Query("SELECT * FROM loans ORDER BY contractTimestamp DESC")
    fun getAllLoans(): Flow<List<LoanEntity>>

    @Query("SELECT * FROM loans WHERE id = :id LIMIT 1")
    suspend fun getLoanById(id: Long): LoanEntity?

    @Query("SELECT * FROM loans WHERE clientId = :clientId ORDER BY contractTimestamp DESC")
    fun getLoansForClient(clientId: Long): Flow<List<LoanEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertLoan(loan: LoanEntity): Long

    @Update
    suspend fun updateLoan(loan: LoanEntity)
}

@Dao
interface InstallmentDao {
    @Query("SELECT * FROM loan_installments ORDER BY dueDateTimestamp ASC")
    fun getAllInstallments(): Flow<List<InstallmentEntity>>

    @Query("SELECT * FROM loan_installments WHERE loanId = :loanId ORDER BY installmentNumber ASC")
    fun getInstallmentsForLoan(loanId: Long): Flow<List<InstallmentEntity>>

    @Query("SELECT * FROM loan_installments WHERE clientId = :clientId ORDER BY dueDateTimestamp ASC")
    fun getInstallmentsForClient(clientId: Long): Flow<List<InstallmentEntity>>

    @Query("SELECT * FROM loan_installments WHERE id = :id LIMIT 1")
    suspend fun getInstallmentById(id: Long): InstallmentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertInstallments(installments: List<InstallmentEntity>)

    @Update
    suspend fun updateInstallment(installment: InstallmentEntity)
}

@Dao
interface PaymentDao {
    @Query("SELECT * FROM payments ORDER BY paymentTimestamp DESC")
    fun getAllPayments(): Flow<List<PaymentEntity>>

    @Query("SELECT * FROM payments WHERE loanId = :loanId ORDER BY paymentTimestamp DESC")
    fun getPaymentsForLoan(loanId: Long): Flow<List<PaymentEntity>>

    @Query("SELECT * FROM payments WHERE clientId = :clientId ORDER BY paymentTimestamp DESC")
    fun getPaymentsForClient(clientId: Long): Flow<List<PaymentEntity>>

    @Query("SELECT * FROM payments WHERE id = :id LIMIT 1")
    suspend fun getPaymentById(id: Long): PaymentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPayment(payment: PaymentEntity): Long

    @Update
    suspend fun updatePayment(payment: PaymentEntity)
}

@Dao
interface CollectionDao {
    @Query("SELECT * FROM collection_attempts ORDER BY timestamp DESC")
    fun getAllAttempts(): Flow<List<CollectionAttemptEntity>>

    @Query("SELECT * FROM collection_attempts WHERE clientId = :clientId ORDER BY timestamp DESC")
    fun getAttemptsForClient(clientId: Long): Flow<List<CollectionAttemptEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAttempt(attempt: CollectionAttemptEntity): Long
}

@Dao
interface CashDao {
    @Query("SELECT * FROM cash_transactions ORDER BY timestamp DESC")
    fun getAllTransactions(): Flow<List<CashTransactionEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTransaction(transaction: CashTransactionEntity): Long
}

@Dao
interface SettingsDao {
    @Query("SELECT * FROM system_settings WHERE id = 1 LIMIT 1")
    fun getSettingsFlow(): Flow<SystemSettingsEntity?>

    @Query("SELECT * FROM system_settings WHERE id = 1 LIMIT 1")
    suspend fun getSettings(): SystemSettingsEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOrUpdateSettings(settings: SystemSettingsEntity)
}
