# Eparts — Extensão Chrome

Projeto isolado para preparar notificações transacionais da Eparts usando o WhatsApp Web já conectado no Chrome.

## Estado atual — versão 0.2.0

- Manifest V3 configurado.
- Popup para ativar/desativar monitoramento.
- Service worker recebe o estado da sessão.
- Content script verifica se a interface do WhatsApp Web parece estar conectada.
- Nenhuma mensagem é enviada nesta versão.

## Integração encontrada no código Eparts

O pedido público é criado pela função SQL RPC `eparts_public_checkout`, que recebe nome, telefone, e-mail opcional, endereço, observações e itens. O painel administrativo recebe eventos INSERT em `eparts_sales` e identifica pedidos de catálogo pelo campo `source === 'catalog'`. A extensão ainda não possui endpoint autenticado e restrito para consumir pedidos e mudanças de status.

## Próximas etapas

1. Criar um endpoint isolado e seguro para pedidos do catálogo e mudanças de status.
2. Definir como o Eparts registra consentimento do cliente para WhatsApp.
3. Implementar fila, idempotência, tentativas e histórico.
4. Implementar envio pelo WhatsApp Web e testar com números autorizados.
5. Homologar no Chrome em Windows 10 e 11.

## Segurança e limitações

- Não armazenar credenciais administrativas nem chave service-role na extensão.
- Não enviar mensagens livres; somente notificações transacionais.
- A automação do WhatsApp Web pode contrariar regras da Meta e causar restrições ou banimento. Esta extensão não elimina esse risco.
- Os seletores internos do WhatsApp Web podem mudar; a detecção da sessão precisa de testes contínuos.
