# Eparts WhatsApp Extension

Extensão Chrome Manifest V3 para o administrador do Eparts consultar pedidos de catálogo e abrir a conversa correspondente no WhatsApp Web.

## Instalação de desenvolvimento
1. Preencha a URL do projeto Supabase, chave pública anon/publishable e UUID da empresa Eparts em Opções.
2. Abra `chrome://extensions`, habilite o modo do desenvolvedor e use **Carregar sem compactação** apontando para esta pasta.
3. Entre com credenciais de usuário cujo papel ativo seja `owner` ou `admin` em `company_members`.
4. Abra o WhatsApp Web para preparar mensagens.

## Escopo de segurança
- Não contém service_role nem segredo privilegiado.
- A validação de papel é feita pelo Supabase; fornecedores e gerentes não passam pela interface.
- As políticas RLS do Eparts continuam sendo a barreira de segurança.
- Envio manual abre a conversa com texto preenchido; o administrador revisa e envia.
- O envio automático é experimental, desligado por padrão e depende do DOM do WhatsApp Web, que pode mudar. Pode falhar e pode gerar restrições na conta por automação não oficial.
- Não faz disparos em massa nem envia campanhas. Use apenas mensagens transacionais relacionadas a pedidos e contatos que esperam esse atendimento.

## Limitações da primeira versão
A primeira versão ainda precisa de teste em uma conta administrativa de homologação antes de ativar o envio automático em produção. A tela de status, reconexão/renovação de sessão, deduplicação persistente e confirmação visual de envio devem ser validadas antes de distribuir a extensão.
