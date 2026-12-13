# Contrato de integração — notificações transacionais Eparts

Este documento define a próxima etapa do projeto. É uma especificação de implementação, não uma integração já ativa.

## Fatos confirmados no código atual

- O checkout público chama `public.eparts_public_checkout`.
- A função recebe nome, telefone, e-mail opcional, endereço, observações e itens.
- O telefone é normalizado para dígitos e salvo no cliente e na venda.
- O pedido é gravado em `public.eparts_sales` com `source='catalog'`, status inicial `pending` e pagamento `pending`.
- A tabela `public.eparts_sale_events` registra alterações de status e pagamento por meio de `eparts_update_sale`.
- O histórico administrativo de notificações em tempo real usa INSERT em `eparts_sales`; ele não é uma fila de WhatsApp e não comprova consentimento.

## Bloqueio obrigatório: consentimento

O checkout atual não registra consentimento específico para WhatsApp. Portanto, nenhuma mensagem pode ser enviada com base apenas na existência de um telefone.

Antes de habilitar notificações:
1. Adicionar no checkout uma opção explícita, desmarcada por padrão, para receber atualizações do pedido por WhatsApp.
2. Registrar o consentimento, data/hora e versão do texto aceito, associado ao cliente e ao pedido.
3. Permitir revogação e impedir novos envios após a revogação.
4. Não enviar mensagens promocionais; somente atualizações do pedido solicitado.

Texto sugerido no checkout:
"Quero receber pelo WhatsApp atualizações sobre este pedido da Eparts. Posso cancelar esse recebimento a qualquer momento."

## Modelo de eventos/outbox recomendado

Criar uma tabela privada de saída transacional, por exemplo `eparts_whatsapp_outbox`, com:
- `id` UUID;
- `company_id`, `sale_id`;
- `event_key` único, por exemplo `sale:<sale_id>:created` ou `sale:<sale_id>:status:<event_id>`;
- `event_type` limitado a `order_received` e `order_status_changed`;
- `recipient_phone` normalizado;
- `consent_snapshot` e referência à evidência de consentimento;
- `payload` mínimo, sem dados desnecessários;
- `state`: `pending`, `processing`, `sent`, `failed`, `cancelled`;
- `attempt_count`, `next_attempt_at`, `last_error`;
- `created_at`, `sent_at`.

A criação do pedido e o evento de saída devem ocorrer na mesma transação. Para mudanças de status, gerar um evento de saída a partir do evento de histórico correspondente. A chave única evita duplicidade em reprocessamentos.

## API privada para a extensão

A extensão não deve receber chave `service_role`, senha de banco ou credenciais administrativas.

Contrato proposto:
- `GET /functions/v1/eparts-whatsapp-next`: reivindica um lote pequeno de notificações elegíveis, com bloqueio atômico e prazo de lease.
- `POST /functions/v1/eparts-whatsapp-result`: registra resultado por `outbox_id`, aceitando apenas estados e campos permitidos.
- Autenticação própria de dispositivo, revogável, com segredo armazenado apenas no armazenamento local da extensão e hash validado no servidor.
- Limitar empresa, volume, frequência, tentativas e validade dos leases no servidor.
- Não confiar em `company_id`, telefone ou texto de mensagem enviados livremente pela extensão; buscar esses dados do registro autorizado no servidor.

## Regras de mensagem

Mensagem de pedido recebido:
"Olá! Recebemos o seu pedido na Eparts! 😊 Seu pedido foi registrado com sucesso. Assim que houver atualização no andamento, avisaremos você por aqui. Atenciosamente, Atendente Virtual Eparts"

Mudança de status: usar modelos fixos para os status permitidos (confirmado, em preparação, enviado, entregue ou cancelado). Não responder mensagens livres nem aceitar conteúdo arbitrário vindo do servidor.

## Segurança e confiabilidade

- Idempotência por `event_key` e `outbox_id`.
- Reenvio somente após erro transitório e com espera progressiva.
- Não repetir automaticamente quando o resultado do envio for incerto; marcar para reconciliação manual para evitar mensagens duplicadas.
- Histórico auditável sem registrar conteúdo sensível desnecessário.
- PIN administrativo local não substitui autenticação do servidor.
- A extensão deve pausar quando o WhatsApp Web desconectar ou quando o monitoramento for desligado.
- A automação do WhatsApp Web continua sujeita às regras e limitações da Meta.

## Não fazer nesta etapa

- Não aplicar migrations no Supabase de produção.
- Não alterar o checkout publicado.
- Não alterar Edertec OS Pro.
- Não distribuir a extensão como pronta.
- Não enviar mensagens sem consentimento confirmado.

## Critérios para liberar homologação

1. Migração e políticas RLS revisadas em ambiente de teste.
2. Consentimento comprovado no checkout e revogação testada.
3. Pedido cria exatamente um evento de saída.
4. Cada mudança de status cria no máximo um evento.
5. Dois consumidores simultâneos não reivindicam o mesmo evento.
6. Falha e reinício não causam duplicidade.
7. Sessão desconectada pausa o processamento.
8. Testes com números controlados, no Chrome e Windows 10/11.
