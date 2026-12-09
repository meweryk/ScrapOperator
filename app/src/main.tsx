import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { seed } from './db/repo';
import { startMirror } from './native/mirror';
import './styles.css';

navigator.storage?.persist?.().catch(() => undefined);

seed().then(startMirror).catch(() => undefined).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
