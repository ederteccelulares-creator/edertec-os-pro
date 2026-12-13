# Eparts — Extensão Chrome

Projeto separado para notificações transacionais da Eparts usando a sessão já conectada do WhatsApp Web.

## Estado

Esta é a base inicial da extensão, ainda não é uma versão instalável para produção. O endpoint real do Eparts, a autenticação do conector, o fluxo de envio no WhatsApp Web e os testes de compatibilidade ainda precisam ser implementados e homologados.

## Regras do projeto

- Não alterar o Edertec OS Pro nem o Eparts publicado.
- Não responder mensagens livres; somente notificações de pedidos e mudanças de status.
- Exigir ativação explícita e permitir desativar os envios.
- Persistir o último identificador processado para evitar duplicidade.
- Não guardar credenciais administrativas no código da extensão.
- Testar em perfil de navegador separado e com números de teste antes de qualquer uso real.

## Próximas etapas

1. Definir e implementar o endpoint autenticado de notificações no backend Eparts.
2. Implementar popup de configuração e estado de conexão.
3. Implementar fila, idempotência, tentativas e registro de erros.
4. Implementar integração com WhatsApp Web e verificar alterações da interface.
5. Testar pedidos criados, mudanças de status, desconexão, reenvio e prevenção de duplicatas.
6. Homologar no Chrome atual em Windows 10 e 11.

O uso de automação do WhatsApp Web pode contrariar regras da Meta e causar restrições ou banimento. Esta extensão não elimina esse risco.
