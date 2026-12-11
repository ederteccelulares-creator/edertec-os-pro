# Edertec WhatsApp — extensão Chrome

Versão inicial de teste, Manifest V3.

## O que faz agora
- Abre o WhatsApp Web com o número e a mensagem preenchidos.
- Guarda localmente no perfil do Chrome o último número e texto usados.
- Não envia mensagens automaticamente, não lê conversas e não captura QR Code.
- O usuário confere o contato e clica em Enviar no próprio WhatsApp Web.

## Instalação local
1. Baixe/clone o repositório e abra `chrome://extensions` no Chrome desktop.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta `extensions/whatsapp-chrome`.
5. Abra o WhatsApp Web, conecte a conta pelo QR Code e teste primeiro com um número próprio.

## Próximas etapas (ainda não implementadas)
1. Definir o contrato de eventos de OS no Edertec OS Pro.
2. Criar uma API autenticada que entregue somente eventos da empresa do usuário.
3. Vincular a extensão à empresa com credencial curta e revogável; nunca colocar chave privilegiada do Supabase na extensão.
4. Implementar fila, idempotência, confirmação e histórico de envio.
5. Automatizar o envio somente depois de testes isolados com empresas fictícias e aprovação do fluxo.

## Segurança e limitações
- Não usar para mensagens em massa ou contatos sem autorização.
- A automação do WhatsApp Web não é uma integração oficial e pode parar após mudanças na interface ou sofrer restrições da plataforma.
- Chrome precisa estar aberto, com WhatsApp Web conectado, para qualquer automação futura.
- Não há integração com Eparts nesta fase.
- Nenhuma migration, Edge Function ou configuração do Supabase remoto é necessária para esta versão.
