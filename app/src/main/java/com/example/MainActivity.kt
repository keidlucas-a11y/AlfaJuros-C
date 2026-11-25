package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import com.example.navigation.ForteCredNavigation
import com.example.ui.ForteCredViewModel
import com.example.ui.theme.ForteCredTheme

class MainActivity : ComponentActivity() {
    private val viewModel: ForteCredViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            ForteCredTheme {
                Surface(modifier = Modifier.fillMaxSize()) {
                    ForteCredNavigation(viewModel = viewModel)
                }
            }
        }
    }
}

