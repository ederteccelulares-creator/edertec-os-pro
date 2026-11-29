import React from 'react';
import ReactDOM from 'react-dom/client';
import CompanyAuthGate from './components/CompanyAuthGate';
import StandaloneFinance from './components/StandaloneFinance';
import CustomerOrderTracking from './components/CustomerOrderTracking';
import CustomerPortal from './components/CustomerPortal';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import PWAUpdatePrompt from './components/PWAUpdatePrompt';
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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PWAInstallPrompt />
    <PWAUpdatePrompt />
    {customerPortalToken ? <CustomerPortal token={customerPortalToken} /> : trackingToken ? <CustomerOrderTracking token={trackingToken} /> : isStandaloneFinance ? <StandaloneFinance /> : <CompanyAuthGate />}
  </React.StrictMode>
);
