# Auditoria técnica — Edertec OS Pro
Data: 2026-12-01
Branch de trabalho: `audit/corrections-dec-2026`
Base: `main`

## Escopo e segurança da execução

Esta auditoria consultou o repositório GitHub e o projeto Supabase de produção em modo de leitura. As correções preparadas estão exclusivamente na branch `audit/corrections-dec-2026`; nenhuma migração, política RLS, permissão, função, configuração de Auth ou dado foi aplicado/alterado no projeto Supabase de produção.

O projeto Supabase consultado está `ACTIVE_HEALTHY`, PostgreSQL 17.12. O projeto contém uma empresa Eparts ativa com o UUID usado nas funções públicas do catálogo.

## Resumo executivo

- O Supabase Advisor não retornou achados críticos na consulta de severidade `critical`.
- O relatório de avisos aponta 8 funções `SECURITY DEFINER` executáveis por `anon`, 39 funções executáveis por `authenticated`, 27 avisos de otimização de políticas RLS, 24 ocorrências de políticas permissivas sobrepostas, 125 FKs sem índice de cobertura, 14 índices sem uso reportado, 2 índices duplicados e 11 tabelas com RLS habilitado sem política.
- A proteção contra senhas comprometidas está desativada.
- A lista de funções Edge ativas é maior que a lista publicada pelo workflow manual de deploy.
- O workflow CI cobre build e testes de PostgreSQL para isolamento entre empresas, permissões financeiras e backup/restauração. Na branch de auditoria foram incluídos testes de regressão específicos para RLS de fornecedores Eparts e para o histórico de movimentações de estoque; ainda não foram executados por CI.

## Achados e ações recomendadas

### P0 — Segurança de funções privilegiadas

O Advisor sinaliza 8 funções públicas `SECURITY DEFINER` executáveis por `anon`. A revisão de código confirma que parte delas tem propósito público legítimo:
- Catálogo e categorias públicas do Eparts.
- Checkout público do Eparts.
- Consulta do portal do cliente e rastreamento de OS por token.
- Aprovação de orçamento/OS por token.

Essas funções não devem ser bloqueadas em lote. O portal usa tokens com hash, validade e revogação; o checkout valida itens e estoque e executa baixa transacional. A próxima correção deve adicionar testes negativos para token inválido/expirado/revogado, empresa divergente, produto de outra empresa, quantidade/estoque inválidos e repetição de chamadas.

A função `is_company_operational_member(uuid)` está concedida a `PUBLIC`. Deve-se revisar todas as políticas e chamadas que dependem dela antes de restringir a concessão; não revogar às cegas.

As funções `eparts_public_catalog`, `eparts_public_categories` e `eparts_public_checkout` usam `search_path=public`. Recomenda-se endurecer o `search_path` e qualificar todas as referências, validando as dependências antes de publicar.

### P0 — Proteção de autenticação

O Advisor informa que a proteção contra senhas comprometidas está desativada. Recomenda-se habilitá-la nas configurações de Auth e testar login, redefinição e troca de senha em homologação antes de aplicar a configuração de produção.

### P1 — Isolamento do Eparts

O UUID fixo nas funções públicas foi conferido e corresponde à empresa ativa chamada Eparts. Portanto, o filtro atual não aponta, por si só, vazamento entre empresas: ele limita intencionalmente o catálogo público a essa empresa. Ainda assim, é uma limitação arquitetural se o produto passar a suportar mais de uma empresa Eparts; nesse cenário, o desenho deve migrar para um identificador público validado e regras explícitas de publicação.

### P1 — Deploy e CI das Edge Functions

O workflow `.github/workflows/deploy-supabase.yml` publica atualmente seis funções: `company-login`, `company-team`, `send-company-welcome`, `restore-company-backup`, `whatsapp-webhook` e `mercadopago-billing`.

O projeto Supabase tem outras funções ativas, incluindo `eparts-supplier-access`, `eparts-product-search`, `eparts-product-photo-search`, `eparts-product-image-ai` e `platform-company-admin`. A função `eparts-supplier-access` estava ativa, mas seu código não estava versionado no repositório. **Correção preparada na branch:** o código ativo foi recuperado para `supabase/functions/eparts-supplier-access/index.ts` e endurecido para conferir os metadados `eparts_supplier`, `supplier_id` e `company_id` antes de atualizar credenciais ou reutilizar uma conta Auth existente. A validação foi isolada em helper com teste unitário Deno; `verify_jwt=true` foi declarado em `supabase/config.toml`, e o workflow passou a executar `deno check` e `deno test` para essa função/helper. O workflow manual de deploy ainda não inclui essa função e ela não foi publicada a partir da branch. O CI também deveria executar verificações estáticas para todas as funções versionadas e testes específicos de Eparts.

### P1 — Documentação de migrações

O checklist `supabase/docs/production-go-live-checklist.md` ainda descreve uma sequência antiga de 18 arquivos `0001` a `0018`, enquanto o histórico atual do banco contém muitas migrações posteriores, incluindo financeiro, PDV, Eparts, acesso financeiro e categorias financeiras. O checklist precisa ser atualizado para refletir a estratégia real de reconciliação do histórico; não habilitar `db push` até reconciliar o estado de produção.

### P2 — Desempenho e manutenção

- 27 políticas RLS reavaliam funções de Auth por linha; avaliar substituição por subconsultas escalares como `(select auth.uid())`, mantendo os mesmos predicados de autorização.
- 24 casos de políticas permissivas sobrepostas precisam de revisão para consolidar regras sem ampliar acesso.
- 125 FKs sem índice de cobertura: priorizar as relações mais usadas por filtros de empresa, filial, OS, vendas e financeiro; medir antes/depois.
- 2 índices duplicados podem ser removidos apenas após conferir definição, dependências e uso.
- 14 índices sem uso reportado não devem ser removidos automaticamente; validar período de observação e consultas reais.
- 11 tabelas com RLS sem política podem estar corretamente inacessíveis por roles comuns; confirmar o modelo de acesso e o uso via service role antes de qualquer ajuste.


### P0 — Revisão de acesso de fornecedores Eparts

A leitura das policies RLS atuais encontrou um ponto que merece correção antes da próxima publicação:

- A policy `eparts_supplier_payouts_read` não exigia `eparts_suppliers.is_active = true`, permitindo que um fornecedor desativado ainda lesse seus repasses.
- A policy `eparts_supplier_self_read` também não exigia `is_active`, mantendo a leitura do próprio cadastro após desativação.
- **Correção preparada na branch:** a migração `20261201183000_eparts_inactive_supplier_read_lockdown.sql` atualiza as duas policies para exigir fornecedor ativo. O teste `supabase/tests/eparts_supplier_security.sql` verifica essas condições e a permanência de RLS habilitado. O workflow de CI foi atualizado para executar esse teste depois das migrações.
- A Edge Function `eparts-supplier-access` não validava a titularidade da conta Auth antes de atualizar a senha nem antes de reutilizar uma conta encontrada pelo e-mail sintético do username. **Correção preparada na branch:** agora exige que os metadados Auth indiquem exatamente `eparts_supplier=true`, `supplier_id` e `company_id` esperados. Contas sem vínculo comprovado são recusadas para revisão manual; o helper possui testes para fornecedor diferente, empresa diferente, marcador ausente e metadados ausentes.



### P1 — Checkout público Eparts e trilha de estoque

A função `eparts_public_checkout` bloqueia as linhas de produto com `FOR UPDATE`, agrega quantidades repetidas por produto, verifica disponibilidade e realiza a baixa dentro da mesma transação. O cálculo de comissão de 12% e a separação por fornecedor estão registrados nos itens da venda.

Pontos para teste/revisão antes de produção:
- A venda pública é criada com status `pending` e `payment_status='pending'`, mas o estoque é baixado imediatamente. Foi localizada a RPC administrativa `eparts_update_sale`, que devolve o estoque ao cancelar um pedido ainda não cancelado; não foi localizada rotina de expiração automática para pedidos públicos pendentes. Definir prazo e processo operacional para pedidos não pagos, evitando reserva indefinida.
- A função `eparts_public_checkout` e a RPC `eparts_create_sale` baixavam estoque sem gravar movimento. A RPC `eparts_update_sale` devolvia estoque ao cancelar sem registrar estorno. O PDV (`eparts_finalize_pos_sale` e `eparts_cancel_pos_sale`) já registrava venda e reversão.
- **Correção preparada na branch:** a migração `20261201190000_eparts_stock_ledger_consistency.sql` atualiza as três RPCs afetadas para registrar movimentos `sale` e `sale_reversal`, preservando validações, transações, cálculo de comissão e grants existentes. O teste `supabase/tests/eparts_stock_ledger.sql` verifica que os cinco caminhos de venda/estorno têm registro no ledger e que os cancelamentos mantêm proteção contra estorno duplicado. O workflow CI foi atualizado para executar o teste.
- Testar duas compras concorrentes para o mesmo produto, carrinho com produto repetido, estoque exato, estoque insuficiente, empresa diferente e reenvio da mesma solicitação.

As três funções SQL públicas `eparts_public_catalog`, `eparts_public_categories` e `eparts_public_checkout` continuam marcadas como `SECURITY DEFINER` com `search_path=public`. O checkout está concedido a `anon`; catálogo e categorias a `anon` e `authenticated`. Manter os grants públicos necessários, mas endurecer o `search_path` e qualificar referências numa migração revisada, com testes de regressão. A função de checkout foi atualizada apenas para registrar os movimentos de estoque; seu `search_path` permanece pendente de endurecimento.

## Cobertura atual de testes observada

O workflow de build executa:
- Build TypeScript/Vite.
- Checagem Deno de duas Edge Functions.
- Aplicação de migrações em PostgreSQL descartável.
- Testes de isolamento de duas empresas.
- Testes de permissões do perfil financeiro.
- Testes de segurança do schema da empresa.
- Teste de regressão RLS dos fornecedores Eparts (adicionado nesta branch; execução pendente).
- Teste de cobertura do ledger de estoque Eparts (adicionado nesta branch; execução pendente).
- Teste unitário Deno para validação de identidade Auth de fornecedor (adicionado nesta branch; execução pendente).
- Testes transacionais de backup/restauração.

Esses testes são uma boa base, mas o próprio checklist reconhece que não substituem smoke tests de integração no Supabase real. Não executar testes destrutivos em produção.

## Plano de correção recomendado

1. Criar testes de regressão para funções públicas e SECURITY DEFINER, incluindo isolamento de empresa.
2. Revisar concessões de execução e `search_path` de funções privilegiadas, uma a uma.
3. Habilitar proteção contra senhas comprometidas após validação em homologação.
4. Adicionar cobertura CI para Edge Functions e Eparts.
5. Atualizar workflow e checklist de deploy após confirmar código, secrets e versões efetivamente publicadas.
6. Otimizar políticas RLS e índices com testes de autorização e medições.
7. Executar smoke tests com duas empresas fictícias em homologação; só então preparar mudanças de produção.


### P1 — Histórico de migrações Eparts ausente no repositório

A consulta de histórico do Supabase confirma que a produção aplicou migrações Eparts entre 20261127105001 e 20261130031425. Treze arquivos-base foram recuperados da branch antiga e restaurados no repositório com os números de versão correspondentes ao histórico de produção: núcleo comercial, vendas, validação de estoque, catálogo público, checkout, gestão de pedidos, histórico, repasses, PDV, código de barras, vínculos de marca e atribuição de vendas por fornecedor. Ainda faltam outras migrações Eparts posteriores (permissões, acesso por username, solicitações de repasse e categorias, entre outras), que precisam ser recuperadas antes de considerar o histórico do módulo integralmente versionado.

O primeiro run #46571011126 falhou porque o schema-base Eparts não estava no repositório. Após recuperar 13 migrações originais, o run [#46571468032](https://github.com/ederteccelulares-creator/edertec-os-pro/actions/runs/46571468032) concluiu com **success nos dois jobs**:
- Job build: build Vite, verificações Deno e teste unitário do helper de identidade Auth passaram.
- Job PostgreSQL: todas as migrações disponíveis foram aplicadas e passaram os testes de segurança do schema, ledger Eparts, RLS de fornecedores, isolamento entre empresas, perfil Financeiro e backup/restauração.

A validação cobre o conjunto recuperado e as correções atuais, mas não significa que todas as migrações Eparts aplicadas em produção já estejam versionadas. Recuperar as migrações Eparts restantes antes de considerar o histórico do módulo completo.

### P2 — Expiração de pedidos públicos pendentes

O checkout público cria pedidos source='catalog', status='pending', payment_status='pending' e baixa o estoque imediatamente. A produção não tem pg_cron instalado (a extensão está disponível, mas installed_version está nulo) e a consulta não encontrou tabela cron.job. Na amostra agregada consultada em 2026-12-01, havia dois pedidos de catálogo, ambos cancelados, e nenhum pedido pendente ativo. A função de checkout não registra uma confirmação de pagamento; entre as funções Eparts ativas não há webhook específico de pagamento.

Não implementar expiração automática até definir a janela comercial (por exemplo, 30, 60 ou 120 minutos) e confirmar o fluxo de pagamento. O cancelamento seguro deve afetar somente pedidos de catálogo não pagos, com stock_restored_at IS NULL, usando bloqueio de linha e registro sale_reversal; nunca devolver estoque de pedido pago.

### P2 — Carrinho administrativo com produto repetido

A RPC eparts_create_sale validava cada linha isoladamente, permitindo que duas linhas do mesmo produto fossem aprovadas separadamente mesmo quando a soma ultrapassava o estoque disponível. A migração 20261201190000_eparts_stock_ledger_consistency.sql agora compara o estoque com a soma das quantidades daquele produto no carrinho, antes de concluir a venda. A checagem foi adicionada ao teste SQL, mas permanece sem execução devido à ausência do schema-base Eparts no CI.

## Status da correção preparada

- Migrações, testes de regressão e ajustes do workflow foram adicionados somente à branch `audit/corrections-dec-2026`.
- O workflow agora também dispara em `push` para `audit/corrections-dec-2026`. O build e as verificações Deno passaram; o job PostgreSQL falhou porque o repositório não contém as migrações-base Eparts necessárias para criar as tabelas. Os testes SQL Eparts e as demais verificações posteriores foram ignorados. Consulte a análise do run #46571011126 acima.
- As correções SQL Eparts passaram na suíte PostgreSQL descartável no CI. Ainda não foram aplicadas ao Supabase de produção. Não fazer merge ou deploy até revisar as migrações Eparts restantes e concluir a comparação com o schema de produção.

## Limites desta auditoria

Não foram realizados testes de interface via navegador, transações reais de PDV, cobranças reais do Mercado Pago, envio real de WhatsApp/e-mail ou restauração de backup em produção. Os logs de Edge Functions consultados não retornaram eventos com a palavra `error` na consulta simples feita; isso não equivale a uma análise completa de todos os erros e serviços.
