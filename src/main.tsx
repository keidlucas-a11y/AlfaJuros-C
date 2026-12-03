import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './index.css';
import { prepararInstalacao } from './lib/instalarApp';

const raiz = document.getElementById('root');
if (!raiz) throw new Error('Elemento #root não encontrado em index.html.');

prepararInstalacao();

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
