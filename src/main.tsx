import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import CrashScreen from './components/CrashScreen';
import './index.css';

// Errors outside React (timers, promises) also go to eagle.log
window.addEventListener('error', e => console.error(`[window.error] ${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener('unhandledrejection', e => console.error(`[unhandledrejection] ${e.reason?.stack ?? e.reason?.message ?? e.reason}`));

const paint = ({ resolved }: { resolved: 'light' | 'dark' }) => { document.documentElement.dataset.theme = resolved; };
window.electronAPI.getThemeMode().then(paint).catch(() => { });
window.electronAPI.onThemeChanged(paint);

createRoot(document.getElementById('root')!).render(<StrictMode><CrashScreen><App /></CrashScreen></StrictMode>);
