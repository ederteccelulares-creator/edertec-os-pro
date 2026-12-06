import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import CompanyAuthGate from './components/CompanyAuthGate';
import StandaloneFinance from './components/StandaloneFinance';
import CustomerOrderTracking from './components/CustomerOrderTracking';
import CustomerPortal from './components/CustomerPortal';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import PWAUpdatePrompt from './components/PWAUpdatePrompt';
import splashImage from './assets/edertec-os-pro-splash.b64?raw';
import './styles.css';
import './components/CompanyAuthLogin.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then(registration => registration.update()).catch(error => {
      console.error('Não foi possível registrar o modo instalável:', error);
    });
  });
}

const params = new URLSearchParams(window.location.search);
const trackingToken = params.get('acompanhar');
const customerPortalToken = params.get('area-cliente');
const basePath = new URL(import.meta.env.BASE_URL, window.location.origin).pathname;
const appPath = window.location.pathname.startsWith(basePath)
  ? '/' + window.location.pathname.slice(basePath.length).split('/').filter(Boolean).join('/')
  : window.location.pathname;
const isStandaloneFinance = appPath === '/financeiro' || appPath === '/finance';

function EdertecStartupSplash() {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 2200)
    return () => window.clearTimeout(timer)
  }, [])
  if (!visible) return null
  return (
    <div className="splash-screen" role="status" aria-label="Carregando Edertec OS Pro">
      <div className="splash-glow" />
      <div className="splash-logo"><img src={`data:image/jpeg;base64,${splashImage.trim()}`} alt="Edertec OS Pro" /></div>
      <div className="splash-wordmark">EDERTEC <span>OS PRO</span></div>
      <p>GESTÃO INTELIGENTE</p>
      <div className="splash-loader"><span /></div>
      <small>Inicializando sistema...</small>
      <em>VERSÃO PROFISSIONAL</em>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PWAInstallPrompt />
    <PWAUpdatePrompt />
    {!customerPortalToken && !trackingToken && !isStandaloneFinance && <EdertecStartupSplash />}
    {customerPortalToken ? <CustomerPortal token={customerPortalToken} /> : trackingToken ? <CustomerOrderTracking token={trackingToken} /> : isStandaloneFinance ? <StandaloneFinance /> : <CompanyAuthGate />}
  </React.StrictMode>
);
