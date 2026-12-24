import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/google-sans/latin-400.css';
import '@fontsource/google-sans/latin-500.css';
import '@fontsource/google-sans/latin-600.css';
import '@fontsource/google-sans/latin-700.css';
import '@fontsource/google-sans/vietnamese-400.css';
import '@fontsource/google-sans/vietnamese-500.css';
import '@fontsource/google-sans/vietnamese-600.css';
import '@fontsource/google-sans/vietnamese-700.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// Đăng ký service worker để ứng dụng hoạt động offline sau lần tải đầu tiên
registerSW({ immediate: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary scopeLabel="KianaOSCE">
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
