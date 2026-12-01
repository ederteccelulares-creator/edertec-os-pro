# Auditoria técnica — Edertec OS Pro
Data: 2026-12-01
Branch de trabalho: `audit/corrections-dec-2026`
Base: `main`

## Escopo e segurança da execução

Esta auditoria inicial consultou o repositório GitHub e o projeto Supabase de produção em modo de leitura. Foi criada uma branch isolada para preparar correções. Nenhuma migração, política RLS, permissão, função, configuração de Auth ou dado de produção foi alterado.

O projeto Supabase consultado está `ACTIVE_HEALTHY`, PostgreSQL 17.12. O projeto contém uma empresa Eparts ativa com o UUID usado nas funções públicas do catálogo.

## Resumo executivo

- O Supabase Advisor não retornou achados críticos na consulta de severidade `critical`.
- O relatório de avisos aponta 8 funções `SECURITY DEFINER` executáveis por `anon`, 39 funções executáveis por `authenticated`, 27 avisos de otimização de políticas RLS, 24 ocorrências de políticas permissivas sobrepostas, 125 FKs sem índice de cobertura, 14 índices sem uso reportado, 2 índices duplicados e 11 tabelas com RLS habilitado sem política.
- A proteção contra senhas comprometidas está desativada.
- A lista de funções Edge ativas é maior que a lista publicada pelo workflow manual de deploy.
- O workflow CI cobre build e testes de PostgreSQL para isolamento entre empresas, permissões financeiras e backup/restauração, mas não executa testes de integração no Supabase real e não contém uma suíte específica de regressão Eparts.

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

O projeto Supabase tem outras funções ativas, incluindo `eparts-supplier-access`, `eparts-product-search`, `eparts-product-photo-search`, `eparts-product-image-ai` e `platform-company-admin`. Elas não aparecem no workflow manual atual. Não se deve adicionar deploy automático sem conferir o código versionado, secrets necessários e configuração `verify_jwt` de cada função. O CI também deveria executar verificações estáticas para todas as funções versionadas e testes específicos de Eparts.

### P1 — Documentação de migrações

O checklist `supabase/docs/production-go-live-checklist.md` ainda descreve uma sequência antiga de 18 arquivos `0001` a `0018`, enquanto o histórico atual do banco contém muitas migrações posteriores, incluindo financeiro, PDV, Eparts, acesso financeiro e categorias financeiras. O checklist precisa ser atualizado para refletir a estratégia real de reconciliação do histórico; não habilitar `db push` até reconciliar o estado de produção.

### P2 — Desempenho e manutenção

- 27 políticas RLS reavaliam funções de Auth por linha; avaliar substituição por subconsultas escalares como `(select auth.uid())`, mantendo os mesmos predicados de autorização.
- 24 casos de políticas permissivas sobrepostas precisam de revisão para consolidar regras sem ampliar acesso.
- 125 FKs sem índice de cobertura: priorizar as relações mais usadas por filtros de empresa, filial, OS, vendas e financeiro; medir antes/depois.
- 2 índices duplicados podem ser removidos apenas após conferir definição, dependências e uso.
- 14 índices sem uso reportado não devem ser removidos automaticamente; validar período de observação e consultas reais.
- 11 tabelas com RLS sem política podem estar corretamente inacessíveis por roles comuns; confirmar o modelo de acesso e o uso via service role antes de qualquer ajuste.

## Cobertura atual de testes observada

O workflow de build executa:
- Build TypeScript/Vite.
- Checagem Deno de duas Edge Functions.
- Aplicação de migrações em PostgreSQL descartável.
- Testes de isolamento de duas empresas.
- Testes de permissões do perfil financeiro.
- Testes de segurança do schema da empresa.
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

## Limites desta auditoria

Não foram realizados testes de interface via navegador, transações reais de PDV, cobranças reais do Mercado Pago, envio real de WhatsApp/e-mail ou restauração de backup em produção. Os logs de Edge Functions consultados não retornaram eventos com a palavra `error` na consulta simples feita; isso não equivale a uma análise completa de todos os erros e serviços.
