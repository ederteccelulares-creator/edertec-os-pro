# Checklist de publicação — Edertec OS Pro

Este roteiro separa a preparação do repositório da ativação de um projeto Supabase real. O CI usa PostgreSQL descartável; ele não configura nem valida um projeto de produção.

## 1. Antes de criar ou alterar o projeto

- [ ] Confirmar que o projeto Supabase de destino é o correto e está no ambiente esperado (homologação ou produção).
- [ ] Registrar o Project URL e o Project Reference ID.
- [ ] Fazer backup do banco de destino antes de qualquer migração.
- [ ] Confirmar que não há dados reais no projeto de homologação ou que existe um plano de migração aprovado.
- [ ] Não usar o teste de isolamento nem o teste transacional de restauração do CI contra produção: eles criam e removem dados sintéticos.

## 2. Configuração do frontend

No painel Supabase, em **Project Settings → API**, obter:
- Project URL → `VITE_SUPABASE_URL`
- Publishable key (ou anon key legada) → `VITE_SUPABASE_ANON_KEY`

Configurar essas duas variáveis no ambiente de build da hospedagem (por exemplo, GitHub Actions/Secrets ou painel do host). Para desenvolvimento local, copiar `.env.example` para `.env.local`.

**Nunca** colocar `service_role`, secret key ou qualquer segredo privilegiado em variável `VITE_*`, arquivo versionado, navegador ou mensagem pública.

## 3. Histórico e aplicação do banco

**Não execute migrações em produção apenas seguindo a numeração dos arquivos.** O histórico deste repositório evoluiu além da sequência antiga 0001–0018, e o estado real do banco de produção precisa ser reconciliado com os arquivos versionados antes de qualquer aplicação.

- [ ] Listar todos os arquivos atuais em `supabase/migrations/` e ordená-los pelo prefixo/timestamp.
- [ ] Comparar a lista com o histórico de migrações registrado no projeto Supabase de destino.
- [ ] Identificar migrações já aplicadas, ausentes, renomeadas, divergentes ou executadas manualmente.
- [ ] Revisar o SQL de cada migração pendente e suas dependências; não presumir que uma migração antiga possa ser reaplicada.
- [ ] Validar a sequência completa em PostgreSQL descartável usando o workflow de CI.
- [ ] Fazer backup verificável e registrar o plano de rollback antes de qualquer mudança real.
- [ ] Aplicar somente um plano de migração reconciliado e aprovado, preferencialmente primeiro em homologação.
- [ ] Interromper o processo ao primeiro erro; não continuar por tentativa.

O workflow de build aplica as migrações versionadas em um PostgreSQL descartável e executa testes de segurança e isolamento. Isso valida a sequência do repositório, mas não prova que ela corresponde ao histórico do banco de produção. O workflow de deploy atual não aplica migrações automaticamente.

## 4. Autenticação

Em **Authentication → URL Configuration**:
- [ ] Definir o Site URL como o domínio final do app.
- [ ] Adicionar as URLs de redirecionamento de produção e homologação.
- [ ] Adicionar a URL local de desenvolvimento apenas se necessária.

Em **Authentication → Providers**:
- [ ] Habilitar Email.
- [ ] Definir se a confirmação de e-mail será obrigatória.
- [ ] Configurar SMTP próprio antes de convidar usuários em produção, para evitar dependência de limites de e-mail de teste.
- [ ] Testar cadastro, confirmação, login, logout e recuperação de senha.

## 5. Edge Functions

O workflow `.github/workflows/deploy-supabase.yml` é manual e atualmente publica estas seis funções:

- `company-login`
- `company-team`
- `send-company-welcome`
- `restore-company-backup`
- `whatsapp-webhook`
- `mercadopago-billing`

A lista de funções ativas no projeto Supabase é maior que essa lista versionada no workflow. Portanto:

- [ ] Conferir o código versionado e a versão atualmente implantada de cada função necessária.
- [ ] Conferir os secrets exigidos por cada função e configurá-los somente no ambiente seguro do Supabase/GitHub.
- [ ] Conferir individualmente `verify_jwt` em `supabase/config.toml` e validar o comportamento de autenticação esperado.
- [ ] Executar verificações estáticas e testes específicos antes de incluir uma função no workflow.
- [ ] Fazer deploy somente por execução manual aprovada do workflow, após validar o ambiente e o Project Ref.
- [ ] Não implantar em lote funções ativas que ainda não tenham código versionado revisado.

O workflow sincroniza secrets do Resend e não executa migrações do banco. Não habilite deploy automático nem amplie a lista de funções sem revisão de segurança. Nunca exponha `SUPABASE_SERVICE_ROLE_KEY` no frontend, em variáveis `VITE_*` ou no repositório.

## 6. Primeiro administrador da plataforma

Depois de criar e confirmar a conta administrativa em **Authentication → Users**, executar no SQL Editor, substituindo pelo UUID exato da conta autorizada:

```sql
insert into public.platform_admins (user_id)
values ('UUID-DO-USUARIO-AUTORIZADO');
```

Não inserir usuários comuns nessa allowlist. Conferir que o usuário consegue abrir o painel Super Admin e que uma conta comum não consegue acessá-lo.

## 7. Smoke tests em homologação

Usar contas e dados fictícios. Não reutilizar dados de clientes reais.

- [ ] Criar empresa e confirmar filial Matriz e período de teste.
- [ ] Criar duas empresas separadas e usuários distintos.
- [ ] Confirmar que clientes, aparelhos, OS, estoque, vendas e financeiro de uma empresa não aparecem na outra.
- [ ] Testar papéis owner, admin, manager, attendant e technician.
- [ ] Criar OS, atribuir técnico, atualizar status, imprimir A4 e consultar histórico.
- [ ] Testar estoque por filial, venda, baixa de estoque e lançamento financeiro.
- [ ] Testar convite por e-mail com conta nova.
- [ ] Testar exportação e validação de backup.
- [ ] Só testar restauração com uma empresa de homologação descartável e backup sintético, respeitando o requisito de destino vazio e mesmo UUID de organização.
- [ ] Confirmar que falhas de restauração não deixam registros parciais.
- [ ] Conferir logs de Auth e Edge Functions; remover dados sintéticos ao final.

Os testes automatizados em `.github/workflows/build.yml` são executados em PostgreSQL descartável. Eles não substituem estes testes de integração em Supabase real.

## 8. Publicação e monitoramento

- [ ] Configurar as duas variáveis públicas do frontend no host.
- [ ] Fazer build de produção e publicar o frontend.
- [ ] Testar login e fluxo principal em navegador desktop e celular.
- [ ] Configurar domínio, HTTPS e política de redirecionamento.
- [ ] Confirmar backups automáticos e retenção do banco conforme o plano Supabase.
- [ ] Definir responsáveis por suporte, incidentes, restauração e revisão de acesso.
- [ ] Revisar custos, cotas e limites antes de abrir cadastro público.

## Critério de liberação

Não liberar para clientes nem aplicar alterações no banco até que o histórico de migrações esteja reconciliado, o plano tenha sido validado em ambiente descartável/homologação, as Edge Functions necessárias tenham sido revisadas e publicadas manualmente, as variáveis e URLs estejam corretas, os testes de duas empresas tenham passado e a revisão de segurança tenha sido concluída.
