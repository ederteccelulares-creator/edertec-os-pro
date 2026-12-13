# Plano de alteração do checkout Eparts — homologação

**Status: proposta técnica; ainda não aplicada ao checkout nem ao banco.**
**Não executar em produção.** O arquivo existe na branch da extensão apenas para revisão.

## Ponto exato de integração confirmado

Arquivo na branch funcional da Eparts: `src/components/EpartsPublicCatalog.tsx`.

O estado atual do formulário contém:
`customer = { name, phone, email, address, notes }`

A chamada atual de checkout envia:
`p_company_id, p_items, p_customer_name, p_customer_phone, p_customer_email, p_customer_address, p_notes`

A função SQL `eparts_public_checkout` grava a venda em `eparts_sales`, com `source='catalog'` e `status='pending'`. O telefone é normalizado e salvo, mas não há parâmetro de consentimento no contrato atual.

## Alteração de interface proposta

Adicionar ao estado do formulário:
`whatsappConsent: false`

Adicionar checkbox desmarcado por padrão, próximo ao campo de telefone:
"Quero receber pelo WhatsApp atualizações sobre este pedido da Eparts. Posso cancelar esse recebimento a qualquer momento."

O usuário ainda pode concluir o pedido sem marcar a opção. A ausência de consentimento não deve bloquear a compra.

No submit:
- enviar `p_whatsapp_consent: customer.whatsappConsent`;
- manter o valor falso se o cliente não marcou a caixa;
- não inferir consentimento a partir do telefone, de pedidos anteriores ou de aceite de termos gerais.

## Alteração necessária no banco

A assinatura da RPC precisa ser atualizada de forma compatível e transacional para receber o novo booleano. O consentimento deve ser salvo na própria venda, junto de:
- booleano de consentimento;
- data/hora do aceite (somente quando verdadeiro);
- versão exata do texto apresentado;
- data/hora de revogação, quando houver.

A fila privada deve aceitar somente vendas com consentimento ativo e telefone válido. A revogação deve cancelar eventos pendentes ainda não enviados.

## Eventos a enfileirar

- INSERT em `eparts_sales`: `order_received`, somente se a venda for de catálogo e o consentimento estiver ativo.
- INSERT em `eparts_sale_events`: `order_status_changed`, somente quando o status realmente mudar e o consentimento continuar ativo.
- Não enfileirar alteração apenas de pagamento, a menos que futuramente seja solicitado e aprovado como tipo separado.
- Uma chave única por evento deve impedir duplicidade.

## Compatibilidade e segurança

- A mudança deve ser feita em branch de homologação da Eparts, nunca na branch de produção.
- Não colocar `service_role`, senha do banco ou segredo de servidor no código da extensão.
- A extensão só deve consumir uma API autenticada, limitada a eventos previamente autorizados.
- O texto da mensagem deve ser montado a partir de modelos fixos; nunca executar texto arbitrário recebido do banco.
- O checkout precisa continuar funcionando para quem não aceita notificações.

## Testes obrigatórios

1. Cliente não marca consentimento: pedido é criado e nenhuma mensagem é enfileirada.
2. Cliente marca consentimento: pedido é criado e um único evento `order_received` é enfileirado.
3. Atualização repetida para o mesmo status: nenhum evento duplicado.
4. Mudança real de status: um único evento é enfileirado.
5. Revogação antes do envio: evento pendente é cancelado.
6. Telefone inválido: checkout mantém a validação existente e nenhum evento é enfileirado.
7. Falha na transação: pedido e evento são revertidos juntos.

## Dependência antes de aplicar

A implementação exige criar uma branch de homologação derivada da versão Eparts que está em produção, revisar a migração e validar o contrato da RPC. Este documento não altera o checkout, as tabelas ou o banco.
