# Auditoria técnica contínua — Edertec OS Pro

## Limites de segurança
- Esta branch é exclusiva para auditoria: `audit/continuous-health-check`.
- Não alterar `main`, produção, credenciais, dados reais ou configurações de deploy durante a auditoria.
- Não incluir nem modificar o módulo Eparts.
- Não executar migrações em banco de produção.
- Correções devem ser isoladas nesta branch, acompanhadas de testes e relatório; merge/publicação exigem decisão separada.

## Estado inicial observado
- `npm run build` executa `tsc -b && vite build`.
- O `package.json` não declara scripts de teste unitário, integração ou ponta a ponta.
- O workflow Build Edertec OS Pro executa build, valida duas Edge Functions com Deno e aplica migrações/testes PostgreSQL em serviço descartável.
- O workflow CI executa instalação e build; não há, no momento, evidência de testes de interface ponta a ponta.
- A automação externa de monitoramento verifica falhas novas nos workflows e prepara correções seguras apenas em branch isolada. Ela não faz merge, deploy, migração nem altera dados.

## Plano de auditoria
1. Autenticação, sessão, recuperação e permissões por perfil.
2. Super Admin, cadastro de empresas, planos e isolamento multiempresa.
3. Ordens de serviço: criação, edição, status, orçamento, garantia, anexos e impressão.
4. PDV: busca, venda, caixa, pagamentos, cancelamentos e relatórios.
5. Produtos, estoque, compras, fornecedores e movimentações.
6. Financeiro: contas, cartões, recebimentos, despesas e conciliação.
7. WhatsApp/Coexy, webhooks e notificações.
8. Backup, restauração, RLS, Storage e segurança das Edge Functions.
9. Interface responsiva, PWA e acessibilidade básica.
10. Performance, erros de console/rede e estabilidade de build/deploy.

## Critério de correção
- Reproduzir o erro e guardar evidência.
- Identificar causa raiz e avaliar impacto.
- Corrigir somente nesta branch.
- Executar build e testes relevantes em ambiente isolado.
- Registrar arquivos alterados, resultado e risco residual.
- Não promover automaticamente para produção.
