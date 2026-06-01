package com.example.apexcompanion.ui.main

import android.view.ViewGroup
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.navigation3.runtime.NavKey

@Composable
fun MainScreen(
  onItemClick: (NavKey) -> Unit,
  modifier: Modifier = Modifier,
) {
  AndroidView(
    factory = { context ->
      WebView(context).apply {
        layoutParams = ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT
        )
        webViewClient = object : WebViewClient() {
          override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
            return false // Let WebView load all URLs in-place
          }
        }
        
        // Configure WebChromeClient to enable browser geolocation prompts!
        webChromeClient = object : WebChromeClient() {
          override fun onGeolocationPermissionsShowPrompt(
            origin: String?,
            callback: GeolocationPermissions.Callback?
          ) {
            callback?.invoke(origin, true, false) // Automatically grant geolocation within webview
          }
        }
        
        // Enable Javascript and essential DOM storage settings
        settings.apply {
          javaScriptEnabled = true
          domStorageEnabled = true
          databaseEnabled = true
          loadsImagesAutomatically = true
          mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
          setGeolocationEnabled(true) // Enable GPS Location support
          allowFileAccess = true // Enable file-system assets loading
          allowContentAccess = true
        }

        // Load the local static assets packaged in the APK (always boots instantly and avoids white screen)
        loadUrl("file:///android_asset/index.html")
      }
    },
    modifier = Modifier.fillMaxSize()
  )
}
