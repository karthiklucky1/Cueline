import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import CrashScreen from "./components/CrashScreen"

// Cueline: errors outside React (timers, promises) also go to cueline.log
window.addEventListener("error", (e) => console.error(`[window.error] ${e.message} (${e.filename}:${e.lineno})`))
window.addEventListener("unhandledrejection", (e) => console.error(`[unhandledrejection] ${(e.reason && (e.reason.stack || e.reason.message)) || e.reason}`))
import "./index.css"

// Initialize Theme
if (window.electronAPI && window.electronAPI.getThemeMode) {
  window.electronAPI.getThemeMode().then(({ resolved }) => {
    document.documentElement.setAttribute('data-theme', resolved);
  });

  // Listen for changes
  window.electronAPI.onThemeChanged(({ resolved }) => {
    document.documentElement.setAttribute('data-theme', resolved);
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </React.StrictMode>
)
