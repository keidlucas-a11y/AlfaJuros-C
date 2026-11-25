package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.ui.theme.GoldDark
import com.example.ui.theme.GoldLight
import com.example.ui.theme.GoldPrimary

@Composable
fun ForteCredLogo(
    modifier: Modifier = Modifier,
    iconSize: Dp = 42.dp,
    textSize: Float = 22f,
    showSubheading: Boolean = true
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(iconSize)
                .background(
                    brush = Brush.linearGradient(
                        colors = listOf(GoldLight, GoldPrimary, GoldDark)
                    ),
                    shape = RoundedCornerShape(10.dp)
                ),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = "AlfaJuros Logo",
                tint = Color.Black,
                modifier = Modifier.size(iconSize * 0.6f)
            )
        }

        Spacer(modifier = Modifier.width(12.dp))

        Column {
            Text(
                text = "AlfaJuros",
                color = GoldPrimary,
                fontSize = textSize.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 1.5.sp
            )
            if (showSubheading) {
                Text(
                    text = "CRÉDITO & EMPRÉSTIMOS",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = (textSize * 0.42f).sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.sp
                )
            }
        }
    }
}
