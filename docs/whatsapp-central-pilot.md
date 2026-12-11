# Piloto — WhatsApp central por QR Code

## Escopo aprovado
- Um único número de teste conectado pelo administrador central.
- Empresas autorizadas solicitam mensagens somente para clientes e ordens de serviço da própria empresa.
- Cada mensagem identifica a assistência e o número da OS.
- Histórico, status de envio e falhas ficam vinculados a company_id e service_order_id.
- O painel central pode consultar o estado da conexão e desconectar/reconectar a sessão.
- Piloto restrito antes de qualquer liberação geral.
- Eparts permanece fora do escopo.

## Arquitetura necessária
1. O painel administrativo solicita ao backend central o estado da sessão e a geração/consulta do QR.
2. Um serviço persistente no VPS mantém a sessão WhatsApp Web; QR e credenciais nunca são armazenados no navegador.
3. Uma Edge Function autenticada recebe solicitações de envio, valida o JWT e confirma no servidor que o usuário pertence à empresa proprietária da OS.
4. O backend enfileira o envio, aplica limite de frequência, idempotência e retentativas controladas.
5. O serviço do VPS envia a mensagem e devolve resultado; o histórico registra empresa, OS, telefone, tipo de evento, status e horários.
6. O administrador central pode pausar a fila e encerrar a sessão.

## Regras de segurança
- Não conceder platform_admin automaticamente ao proprietário da Edertec.
- Autorizar a gestão da sessão por uma permissão central explícita e mínima.
- Nunca confiar em company_id enviado pelo navegador sem validar a associação da OS no servidor.
- Não expor tokens, arquivos de sessão ou QR em logs.
- Cada empresa consulta apenas seus próprios registros.
- Não alterar a integração Meta Cloud API existente; manter os dois caminhos separados.
- Não tocar no projeto Eparts.

## Eventos iniciais do piloto
- OS recebida.
- Aguardando aprovação.
- Orçamento aprovado ou recusado.
- Aguardando peça.
- Em conserto.
- Aparelho pronto para retirada.
- OS entregue.

## Bloqueio operacional atual
A branch contém somente o código existente; ainda não há serviço de sessão QR implementado. A implementação e o teste ponta a ponta dependem de acesso operacional ao VPS Hostinger para instalar e manter o processo persistente. Sem esse acesso, não é seguro publicar um painel que apenas mostre um QR fictício ou prometa envios que não funcionam.

## Critérios para considerar o piloto pronto
- QR real escaneável e sessão persistente após reinício.
- Envio de teste para um número autorizado.
- Uma OS de uma empresa não pode ser usada por outra empresa.
- Histórico e falhas conferidos.
- Limites de envio e pausa administrativa testados.
- Build aprovado e validação em ambiente separado antes de qualquer deploy.

## Implementação inicial da interface (11/12/2026)
- Criada a aba “WhatsApp · teste privado” no painel da assistência.
- A aba é exibida somente quando o e-mail autenticado corresponde à conta de teste previamente autorizada.
- O painel informa que o QR real ainda depende do serviço persistente no VPS; os controles de gerar QR e desconectar permanecem desabilitados.
- Esta proteção de visibilidade no frontend não substitui autorização no backend. Antes de habilitar qualquer ação, a API deverá validar o usuário autenticado no servidor.
- Nenhum deploy foi feito. Nenhuma sessão WhatsApp foi criada e nenhuma mensagem foi enviada.


## Preparação técnica adicionada à branch (11/12/2026)
- Migration SQL preparada em `supabase/migrations/20261211200000_whatsapp_qr_pilot.sql`: allowlist mínima de administrador, estado singleton da sessão e fila de mensagens com RLS e validação da combinação OS/empresa por trigger.
- A migration contém somente o usuário previamente autorizado na allowlist. Ela está no GitHub, mas **não foi aplicada** ao Supabase.
- Edge Function `supabase/functions/whatsapp-qr-pilot/index.ts` criada com JWT obrigatório: consulta de estado restrita à allowlist e inclusão de mensagens somente após validar a associação do usuário à empresa, buscar OS/cliente/telefone no banco e montar mensagem com nome da assistência e número da OS.
- A fila usa chave de idempotência e registra empresa e OS. A função ainda não foi implantada nem testada; não há envio real.
- A função não expõe QR, segredo ou arquivo de sessão. O serviço persistente do VPS ainda será responsável por conectar ao WhatsApp e processar a fila.
- Próximas validações antes de aplicar: revisar migration, confirmar comportamento de RLS/trigger, configurar secrets no ambiente de teste, implantar a Edge Function em projeto de teste e executar testes negativos de isolamento entre empresas.
