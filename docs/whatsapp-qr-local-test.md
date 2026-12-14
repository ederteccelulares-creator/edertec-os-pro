# Validação local isolada — piloto WhatsApp QR

## Objetivo e limites

Este roteiro prepara a validação do piloto em Supabase Local. Ele não cria projeto na nuvem e não usa o banco BR de produção, o projeto financeiro, o projeto Silvia ou o Eparts.

**Não execute** `supabase link`, `supabase db push`, `supabase migration up` contra projeto remoto, `supabase functions deploy` ou qualquer comando apontado para produção durante esta etapa.

O banco local é descartável. `supabase db reset` apaga e recria somente o banco local associado ao Supabase CLI.

## Pré-requisitos

- Docker Desktop ou Docker Engine em execução.
- Supabase CLI instalado.
- Node.js 20 ou superior e npm.
- Repositório na branch `feature/whatsapp-qr-owner-only`.

## 1. Preparar o ambiente

Na raiz do repositório:

```bash
git switch feature/whatsapp-qr-owner-only
npm install
npm run build
npm run test:whatsapp-pilot
supabase start
```

O primeiro `supabase start` inicia os serviços locais e mostra URLs e chaves locais. Não copie essas credenciais para produção.

## 2. Aplicar migrations somente no banco local

Depois de conferir que o Supabase CLI está usando a instância local:

```bash
supabase status
supabase db reset
```

Confirme que o host/porta exibidos por `supabase status` são locais antes de continuar. Não use `supabase link` nesta validação.

Se alguma migration anterior do projeto falhar no ambiente local, pare e registre a primeira migration e o erro. Não tente corrigir executando migrations no banco remoto.

## 3. Validar a migration do piloto

A migration `20261211200000_whatsapp_qr_pilot.sql` deve criar as três tabelas do piloto, habilitar RLS e restringir escrita da fila ao backend. Ela deve rejeitar uma combinação de OS e empresa que não corresponda.

A verificação estática `npm run test:whatsapp-pilot` confirma contratos básicos no código, mas **não prova isolamento real no PostgreSQL**. Para provar RLS são necessários dois usuários autenticados e duas empresas fictícias no banco local.

## 4. Cenários de integração obrigatórios

Use somente UUIDs, usuários, empresas, clientes, telefones e OS fictícios criados no banco local:

| Cenário | Resultado esperado |
|---|---|
| Usuário A consulta histórico da Empresa A | Permitido |
| Usuário A consulta histórico da Empresa B | Nenhuma linha retornada |
| Usuário B consulta histórico da Empresa B | Permitido |
| Usuário B consulta histórico da Empresa A | Nenhuma linha retornada |
| Usuário A solicita envio para OS da Empresa B | HTTP 403 |
| Inserção com OS da Empresa A e company_id da Empresa B | Rejeitada pelo trigger |
| Evento incompatível com status atual da OS | HTTP 409 |
| Repetição da mesma chave de idempotência na mesma empresa | HTTP 409 |
| Telefone ausente ou inválido | HTTP 422 |
| Usuário fora da allowlist consulta sessão | HTTP 403 |

Não habilite envio real, QR real ou conexão com número de WhatsApp durante esses testes.

## 5. Encerramento

Depois de salvar os resultados:

```bash
supabase stop
```

Mantenha o PR #122 como draft/em revisão. Não faça merge nem deploy até os testes negativos de isolamento passarem e a migration/função serem revisadas.

## Critério de segurança

Qualquer falha de isolamento, permissão inesperada, migration incompatível ou dúvida sobre o destino do banco interrompe o teste. Nenhuma empresa ativa ou plano pago pode ser usado como massa de teste.
