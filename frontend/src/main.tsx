// ── DOM Mutation Protection ──────────────────────────────────────────────────
// Prevents Google Chrome Auto-Translate, translation extensions, and 3rd-party
// DOM injectors (e.g., QR scanners) from crashing React reconciliation with:
// "NotFoundError: Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[DOM Protection] removeChild parent mismatch bypassed:', child);
      }
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[DOM Protection] insertBefore parent mismatch bypassed:', referenceNode);
      }
      return newNode;
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}

import React, { Component, type ErrorInfo, type ReactNode } from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import App from './App'
import './styles/tokens.css'
import './components/ui/ui.css'
import './assets/css/style.css'
import './assets/css/common.css'
import './assets/css/portal.css'
import './styles/print.css'
import './i18n'

// Global utility for confirm dialogs that return a promise
// toastConfirm is now bound to window inside ToastProvider

/** Top-level error boundary – catches any render crash and shows a readable message instead of a blank screen */
class RootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RootErrorBoundary] Uncaught render error:', error, info);
  }
  render() {
    if (this.state.error) {
      const err = this.state.error as Error;
      const isDev = import.meta.env.DEV;
      return (
        <div style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif', padding: 40, background: '#f8fafc', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ maxWidth: 520, width: '100%', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 32 }}>
            <h1 style={{ color: '#0f172a', fontSize: 20, fontWeight: 600, margin: '0 0 8px' }}>
              Something went wrong
            </h1>
            <p style={{ color: '#475569', fontSize: 14, lineHeight: 1.5, margin: '0 0 20px' }}>
              An unexpected display error occurred. Reload the page to continue, or contact your school administrator if the issue persists.
            </p>
            {isDev && (
              <pre style={{ background: '#0f172a', color: '#f8fafc', padding: 16, borderRadius: 6, overflowX: 'auto', fontSize: 12, whiteSpace: 'pre-wrap', marginBottom: 20 }}>
                {err.message}{'\n\n'}{err.stack}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ padding: '8px 16px', background: 'var(--brand, #1d4ed8)', color: 'var(--on-brand, #ffffff)', border: 'none', borderRadius: 4, cursor: 'pointer', fontWeight: 500, fontSize: 14 }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>,
)
