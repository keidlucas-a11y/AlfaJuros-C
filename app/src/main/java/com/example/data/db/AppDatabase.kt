package com.example.data.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.example.data.dao.*
import com.example.data.model.*

@Database(
    entities = [
        UserEntity::class,
        AuditLogEntity::class,
        ClientEntity::class,
        ClientReferenceEntity::class,
        ClientDocumentEntity::class,
        CreditAnalysisEntity::class,
        LoanEntity::class,
        InstallmentEntity::class,
        PaymentEntity::class,
        CollectionAttemptEntity::class,
        CashTransactionEntity::class,
        SystemSettingsEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun userDao(): UserDao
    abstract fun auditDao(): AuditDao
    abstract fun clientDao(): ClientDao
    abstract fun creditAnalysisDao(): CreditAnalysisDao
    abstract fun loanDao(): LoanDao
    abstract fun installmentDao(): InstallmentDao
    abstract fun paymentDao(): PaymentDao
    abstract fun collectionDao(): CollectionDao
    abstract fun cashDao(): CashDao
    abstract fun settingsDao(): SettingsDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "fortecred_db"
                ).fallbackToDestructiveMigration()
                 .build()
                INSTANCE = instance
                instance
            }
        }
    }
}
