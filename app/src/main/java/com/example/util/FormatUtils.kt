package com.example.util

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object FormatUtils {
    private val localeBrl = Locale("pt", "BR")
    private val currencyFormat = NumberFormat.getCurrencyInstance(localeBrl)
    private val dateFormat = SimpleDateFormat("dd/MM/yyyy", localeBrl)
    private val dateTimeFormat = SimpleDateFormat("dd/MM/yyyy HH:mm", localeBrl)

    fun formatCurrency(value: Double): String {
        return currencyFormat.format(value)
    }

    fun formatDate(timestamp: Long): String {
        if (timestamp <= 0) return "-"
        return dateFormat.format(Date(timestamp))
    }

    fun formatDateTime(timestamp: Long): String {
        if (timestamp <= 0) return "-"
        return dateTimeFormat.format(Date(timestamp))
    }

    fun parseDateToTimestamp(dateStr: String): Long {
        return try {
            dateFormat.parse(dateStr)?.time ?: System.currentTimeMillis()
        } catch (e: Exception) {
            System.currentTimeMillis()
        }
    }

    fun formatCpf(cpf: String): String {
        val clean = cpf.replace(Regex("[^0-9]"), "")
        if (clean.length != 11) return cpf
        return "${clean.substring(0, 3)}.${clean.substring(3, 6)}.${clean.substring(6, 9)}-${clean.substring(9)}"
    }

    fun formatPhone(phone: String): String {
        val clean = phone.replace(Regex("[^0-9]"), "")
        if (clean.length == 11) {
            return "(${clean.substring(0, 2)}) ${clean.substring(2, 7)}-${clean.substring(7)}"
        } else if (clean.length == 10) {
            return "(${clean.substring(0, 2)}) ${clean.substring(2, 6)}-${clean.substring(6)}"
        }
        return phone
    }

    fun cleanNumberOnly(text: String): String {
        return text.replace(Regex("[^0-9]"), "")
    }

    fun buildWhatsAppUrl(phone: String, message: String): String {
        val cleanPhone = cleanNumberOnly(phone)
        val formattedPhone = if (cleanPhone.startsWith("55")) cleanPhone else "55$cleanPhone"
        val encodedMsg = java.net.URLEncoder.encode(message, "UTF-8")
        return "https://api.whatsapp.com/send?phone=$formattedPhone&text=$encodedMsg"
    }
}
