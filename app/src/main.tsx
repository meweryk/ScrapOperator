import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { seed } from './db/repo';
import './styles.css';

seed().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
