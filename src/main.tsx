import React from 'react';
import ReactDOM from 'react-dom/client';
import { NeronConsole } from './NeronConsole';
import './styles/global.css';

// Sans ErrorBoundary, une erreur de rendu laisse un ecran noir muet
// (constate sur iPhone le 26/12/2026) : on affiche l erreur a la place.
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ color: '#ffb4b4', background: '#1a0505', padding: 24, fontFamily: 'monospace', whiteSpace: 'pre-wrap', minHeight: '100dvh' }}>
          <h2>NéronWeb a planté</h2>
          <p>{String(this.state.error.message || this.state.error)}</p>
          <pre style={{ fontSize: 11, opacity: 0.8 }}>{this.state.error.stack}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <NeronConsole />
  </ErrorBoundary>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/neron/sw.js').catch(() => {});
  });
}
