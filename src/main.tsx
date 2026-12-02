import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const isExtensionBridgeError = (message: string, sourceOrStack: string): boolean => {
    const fromExtension = sourceOrStack.includes('chrome-extension://') || sourceOrStack.includes('moz-extension://');
    if (!fromExtension) return false;
    return (
      message.includes('Receiving end does not exist') ||
      message.includes('Could not establish connection') ||
      message.includes('Failed to connect to MetaMask') ||
      message.includes('Extension context invalidated')
    );
  };

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error instanceof Error ? event.error.message : '');
    const stack = `${event.filename || ''} ${event.error instanceof Error ? event.error.stack || '' : ''}`;
    if (isExtensionBridgeError(msg, stack)) {
      event.preventDefault();
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason === 'object' && 'message' in reason
          ? String((reason as {message?: unknown}).message ?? '')
          : '';
    const stack = reason instanceof Error ? reason.stack || '' : '';
    if (isExtensionBridgeError(msg, stack)) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
