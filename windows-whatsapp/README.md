# Eparts WhatsApp para Windows

Aplicativo desktop experimental para vincular uma conta do WhatsApp por QR Code usando WhatsApp Web.

## Estado atual
Esta é a primeira etapa: conexão local e persistência de sessão com LocalAuth. **Ainda não está integrado aos pedidos do Eparts e não deve ser usado em produção.** O próximo passo é implementar uma ponte autenticada com o Eparts, com fila idempotente, validação de empresa e registro de resultados sem armazenar conversas ou mídias.

## Desenvolvimento
Requer Node.js 20 ou superior e Windows 10 atualizado.
```powershell
cd windows-whatsapp
npm install
npm start
``

## Gerar instalador
```powershell
npm run dist:win
``
O instalador será criado em `dist/`.

## Segurança e limitações
- Não usa API oficial da Meta.
- A automação do WhatsApp Web não é oficial e pode desconectar ou causar restrições à conta.
- A sessão fica armazenada localmente no perfil do Windows; proteja o computador com senha e não compartilhe a pasta de dados.
- Não compartilhe QR Code ou arquivos de sessão.
- O aplicativo ainda não envia mensagens automaticamente; não habilitar em produção antes da integração e dos testes.
