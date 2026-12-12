import React from 'react'
import ReactDOM from 'react-dom/client'
import { installConsoleCapture } from './lib/consoleCapture'
import App from './App'
import './index.css'

installConsoleCapture()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// Keeps the files the app has already loaded, so it opens offline and can be
// installed. It caches responses as they pass through; it never fetches
// anything on its own.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
