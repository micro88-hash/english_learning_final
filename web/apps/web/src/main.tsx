import { createRoot } from 'react-dom/client';
import { Boot } from './boot.tsx';
import './theme.css';

createRoot(document.getElementById('root')!).render(<Boot />);
if ('serviceWorker' in navigator && location.protocol !== 'lola:' && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e: unknown) => console.error('No offline start', e));
}
