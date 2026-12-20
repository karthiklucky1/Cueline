import React from 'react';

// Cueline: if a screen throws while drawing, React leaves the window empty (black).
// Show what happened and a Reload button instead.

interface State { error: Error | null }

export default class CrashScreen extends React.Component<{ children: React.ReactNode }, State> {
    state: State = { error: null };

    static getDerivedStateFromError(error: Error): State {
        return { error };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        // Shows up in cueline.log (the main process records page errors)
        console.error(`[CrashScreen] ${error?.stack || error}\n${info.componentStack || ''}`);
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#141414', color: '#e5e5e5', fontFamily: '-apple-system, system-ui, sans-serif' }}>
                <div style={{ maxWidth: 520, padding: 24, borderRadius: 16, background: '#1e1e1e', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Cueline hit a problem drawing this window</div>
                    <div style={{ fontSize: 12, color: '#a3a3a3', marginBottom: 12, wordBreak: 'break-word' }}>{String(this.state.error?.message || this.state.error)}</div>
                    <button
                        onClick={() => window.location.reload()}
                        style={{ padding: '6px 14px', borderRadius: 999, border: 'none', background: '#F5A524', color: '#111', fontWeight: 600, cursor: 'pointer' }}
                    >
                        Reload
                    </button>
                    <div style={{ fontSize: 11, color: '#737373', marginTop: 12 }}>The details are saved in ~/Library/Logs/Cueline/cueline.log</div>
                </div>
            </div>
        );
    }
}
