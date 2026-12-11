import { MessageCircle, QrCode, ShieldCheck, Server, LockKeyhole } from 'lucide-react'
import './CompanyWhatsAppQrTestPanel.css'

export default function CompanyWhatsAppQrTestPanel() {
  return (
    <section className="company-panel">
      <div className="company-panel-head">
        <div>
          <b>WhatsApp central · piloto privado</b>
          <small>Área de teste restrita à conta autorizada</small>
        </div>
        <MessageCircle size={22} />
      </div>

      <div className="company-notice-banner">
        Esta tela está liberada somente para a conta de teste autorizada. Nenhuma outra assistência verá este menu.
      </div>

      <div className="company-panel-head">
        <div>
          <b>Conexão do número de teste</b>
          <small>O QR Code real depende do serviço persistente no VPS Hostinger.</small>
        </div>
        <span className="company-status-pill company-status-pending">Aguardando serviço</span>
      </div>

      <div className="company-whatsapp-qr-placeholder">
        <QrCode size={42} />
        <b>QR Code ainda não disponível</b>
        <p>O serviço que cria e mantém a sessão do WhatsApp ainda não foi instalado. Por segurança, não exibimos um código fictício e não solicitamos o escaneamento neste momento.</p>
      </div>

      <div className="company-whatsapp-pilot-grid">
        <article>
          <Server size={19} />
          <b>Serviço do VPS</b>
          <small>Aguardando instalação e configuração.</small>
        </article>
        <article>
          <ShieldCheck size={19} />
          <b>Acesso individual</b>
          <small>Menu visível somente nesta conta autorizada.</small>
        </article>
        <article>
          <LockKeyhole size={19} />
          <b>Empresas isoladas</b>
          <small>O envio deverá validar a empresa e a OS no servidor.</small>
        </article>
      </div>

      <div className="company-form-actions">
        <button type="button" className="company-primary" disabled title="Disponível após instalar o serviço do VPS">Gerar QR Code</button>
        <button type="button" className="company-secondary" disabled title="Disponível após estabelecer a primeira conexão">Desconectar número</button>
      </div>

      <p className="company-empty">
        Próxima etapa técnica: instalar o serviço de sessão no VPS, criar a comunicação autenticada com o painel e então habilitar os controles de conexão. A integração oficial Meta já existente não será alterada.
      </p>
    </section>
  )
}
