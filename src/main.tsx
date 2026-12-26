import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import CrashScreen from './windows/CrashScreen';
import './index.css';

// Errors outside React (timers, promises) also go to eagle.log
window.addEventListener('error', e => console.error(`[window.error] ${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener('unhandledrejection', e => console.error(`[unhandledrejection] ${e.reason?.stack ?? e.reason?.message ?? e.reason}`));

// The system shows a title attribute in its own small window, and a screen share can see that even while Eagle
// is hidden. Eagle's code has none; this takes away those that a library or an AI's text brings along.
window.addEventListener('mouseover', e => (e.target as Element).closest?.('[title]')?.removeAttribute('title'), true);

const paint = ({ resolved }: { resolved: 'light' | 'dark' }) => { document.documentElement.dataset.theme = resolved; };
window.electronAPI.getTheme().then(paint).catch(() => { });
window.electronAPI.onThemeChanged(paint);

createRoot(document.getElementById('root')!).render(<StrictMode><CrashScreen><App /></CrashScreen></StrictMode>);
