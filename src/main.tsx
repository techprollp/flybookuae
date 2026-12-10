import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({
  immediate: true,
  onNeedRefresh() {
    // Auto-updates via VitePWA registerType: 'autoUpdate'
  },
  onOfflineReady() {
    // App shell ready for offline use
  },
});

createRoot(document.getElementById('root')!).render(<App />);
