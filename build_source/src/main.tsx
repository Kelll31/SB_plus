import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import App from './App.tsx';
import './index.css';

const { pathname, hash, origin } = window.location;
if (pathname === '/' && hash.startsWith('#/')) {
  try {
    const legacyUrl = new URL(hash.slice(1), origin);
    if (legacyUrl.origin === origin) {
      window.history.replaceState(null, '', legacyUrl.pathname + legacyUrl.search + legacyUrl.hash);
    }
  } catch { /* Keep the home page for malformed legacy links. */ }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </StrictMode>,
);
