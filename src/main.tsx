import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Wrench, Package, ShoppingCart, ChartNoAxesCombined } from 'lucide-react';
import CompanyAuthGate from './components/CompanyAuthGate';
import StandaloneFinance from './components/StandaloneFinance';
import CustomerOrderTracking from './components/CustomerOrderTracking';
import CustomerPortal from './components/CustomerPortal';
import PublicSalesPage from './components/PublicSalesPage';
import PWAInstallPrompt from './components/PWAInstallPrompt';
import PWAUpdatePrompt from './components/PWAUpdatePrompt';
import splashImage from './assets/edertec-os-pro-splash.b64?raw';
import './styles.css';
import './components/CompanyAuthLogin.css';
import { supabase } from './lib/supabase';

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
const isPublicSalesPage = appPath === '/vendas';

// Registra uma visita por carregamento, usando apenas uma chave aleatória da sessão do navegador.
try {
  if (supabase) {
    let visitorKey = window.sessionStorage.getItem('edertec-platform-visitor-session');
    if (!visitorKey) {
      visitorKey = window.crypto.randomUUID();
      window.sessionStorage.setItem('edertec-platform-visitor-session', visitorKey);
    }
    void supabase.rpc('record_platform_site_visit', { p_visitor_key: visitorKey, p_path: window.location.pathname })
      .then(({ error }) => { if (error) console.warn('Não foi possível registrar a visita ao site:', error.message); });
  }
} catch (error) {
  console.warn('Não foi possível iniciar a contagem de visitas desta sessão:', error);
}

function EdertecStartupSplash() {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 10000)
    return () => window.clearTimeout(timer)
  }, [])
  if (!visible) return null
  return (
    <div className="splash-screen" role="status" aria-label="Carregando Edertec OS Pro">
      <div className="splash-beam splash-beam-top" />
      <div className="splash-beam splash-beam-bottom" />
      <div className="splash-glow" />
      <div className="splash-content">
        <div className="splash-logo"><img src={`data:image/jpeg;base64,${splashImage.trim()}`} alt="Logo Edertec OS Pro" /></div>
        <div className="splash-wordmark">EDERTEC <span>OS PRO</span></div>
        <p className="splash-tagline">GESTÃO INTELIGENTE DE ORDENS DE SERVIÇO</p>
        <div className="splash-modules" aria-label="Módulos do sistema">
          <div><Wrench aria-hidden="true" /><span>Assistência<br />Técnica</span></div>
          <div><Package aria-hidden="true" /><span>Estoque</span></div>
          <div><ShoppingCart aria-hidden="true" /><span>Vendas (PDV)</span></div>
          <div><ChartNoAxesCombined aria-hidden="true" /><span>Financeiro</span></div>
        </div>
        <div className="splash-loader"><span /></div>
        <small>Inicializando sistema...</small>
      </div>
      <em>VERSÃO PROFISSIONAL</em>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PWAInstallPrompt />
    <PWAUpdatePrompt />
    {!customerPortalToken && !trackingToken && !isStandaloneFinance && !isPublicSalesPage && <EdertecStartupSplash />}
    {customerPortalToken ? <CustomerPortal token={customerPortalToken} /> : trackingToken ? <CustomerOrderTracking token={trackingToken} /> : isStandaloneFinance ? <StandaloneFinance /> : isPublicSalesPage ? <PublicSalesPage /> : <CompanyAuthGate />}
  </React.StrictMode>
);
