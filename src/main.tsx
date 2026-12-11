import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import LiteApp from './LiteApp.tsx';
import './index.css';

const isLite =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('lite') === '1';

createRoot(document.getElementById('root')!).render(isLite ? <LiteApp /> : <App />);
