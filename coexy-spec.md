# Coexy — Especificação de Integração (Edertec OS Pro)

## Regra fundamental
O Coexy é um relay transparente para a WhatsApp Cloud API da Meta. Não inventar endpoints de envio próprios. Para envio, usar os mesmos métodos, paths, query params e bodies documentados pela Meta, substituindo somente:
- Base URL Meta: `https://graph.facebook.com/v23.0/`
- Base URL Coexy: `https://api.coexy.com.br/functions/v1/meta-proxy/`
- Bearer Meta token: substituir por `channel_token`.

## Credenciais e usos
- `COEXY_API_KEY`: Management API `https://api.coexy.com.br/functions/v1/api`, header `x-api-key`.
- `channel_token`: Meta Proxy, header `Authorization: Bearer <channel_token>`.
- `phone_number_id`: entidade usada para enviar mensagens.
- `waba_id`: entidade usada para consultar templates.
- `COEXY_HMAC_SECRET`: validar webhooks recebidos.
Nunca confundir API key com channel token. Nunca expor qualquer segredo no frontend; guardar no servidor/Supabase Vault.

## Management API
- `GET /channels`: listar canais.
- `POST /channels`: criar canal, body `{ "name": "..." }`.
- `GET /channels/:id`: consultar canal.
- `DELETE /channels/:id`: remover canal (canal ativo exige `?force=true`).
- `POST /webhooks`: criar webhook com `name`, URL HTTPS e eventos.
- `PATCH /webhooks/:id`: atualizar webhook.
- `DELETE /webhooks/:id`: remover webhook.
Autenticação: `x-api-key: <COEXY_API_KEY>`. Respeitar rate limits e `Retry-After`.

## Meta Proxy
Base: `https://api.coexy.com.br/functions/v1/meta-proxy`; autenticação: `Authorization: Bearer <channel_token>`.
Envio: `POST /{phone_number_id}/messages`. Upload: `POST /{phone_number_id}/media`. Templates: `GET /{waba_id}/message_templates`. Demais payloads seguem a documentação oficial Meta: https://developers.facebook.com/docs/whatsapp/cloud-api/reference.
Chamadas sempre pelo backend/Edge Function, nunca diretamente pelo React.

## Webhooks
O Coexy entrega payload nativo da Meta sem transformação. Consultar obrigatoriamente:
- https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
- https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/components

Headers: `X-Coexy-Signature: sha256=<hex>`, `webhook-id`, `webhook-timestamp`. Verificar HMAC-SHA256 sobre o body raw antes do JSON parse, usando comparação em tempo constante. Responder 2xx rapidamente (máximo 10 s), processar em background e usar `webhook-id` e `wamid` para idempotência.

## Recuperação e erros
- 401: conferir credencial correta.
- 403: canal não está active.
- 429: respeitar `Retry-After`.
- 503 `CHANNEL_DISCONNECTED`: NÃO recriar o canal; reconectar pelo `connect_url`. Webhooks e configurações são preservados.

## Segurança
Não usar `COEXY_API_KEY` no meta-proxy. Não guardar segredos em React, localStorage, git ou logs. Guardar segredos em Supabase Vault e acessá-los somente por Edge Functions autorizadas.