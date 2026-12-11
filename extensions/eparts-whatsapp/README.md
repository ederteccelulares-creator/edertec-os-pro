# Eparts WhatsApp — extensão Chrome

Extensão independente para o administrador consultar pedidos do catálogo Eparts e preparar mensagens pelo WhatsApp Web.

## Instalação de desenvolvimento
1. Abra `chrome://extensions` no Google Chrome.
2. Ative **Modo do desenvolvedor** e clique em **Carregar sem compactação**.
3. Selecione esta pasta.
4. Abra a extensão, configure a URL/chave pública/UUID da empresa e entre com usuário ativo de papel `owner` ou `admin`.

## Recursos nesta versão
- Lista os últimos 50 pedidos de origem `catalog` e carrega os itens do pedido.
- Mensagem editável com variáveis `{nome}`, `{pedido}`, `{total}`, `{status}` e `{itens}`.
- Envio manual: abre a conversa com texto preenchido; o administrador revisa e clica em Enviar.
- Envio automático experimental: acompanha novos pedidos pendentes, abre o WhatsApp Web e só clica em Enviar quando o texto no campo corresponde exatamente à mensagem enfileirada.
- Histórico local dos envios/preparações no navegador.

## Segurança e limites
- Somente proprietário/administrador ativo pode entrar; fornecedor e gerente não passam pela verificação.
- Usa apenas chave pública Supabase; nunca use service_role.
- O banco continua aplicando suas próprias políticas RLS.
- O envio automático é não oficial, pode falhar quando o WhatsApp Web mudar e pode gerar restrições na conta. Está desligado por padrão. Use apenas mensagens de atendimento esperadas pelo cliente; não use para campanhas ou disparos em massa.
- O histórico é local ao navegador e não é um registro oficial no banco.
- Um clique no botão do WhatsApp não garante entrega ou leitura da mensagem.

## Ainda requer validação
Antes de uso diário, testar login, RLS, mensagens, fila automática e recuperação de sessão em uma conta de teste. Esta branch não publica nem altera o site Eparts.
