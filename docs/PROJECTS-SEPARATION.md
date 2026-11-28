# Mapa de separação dos projetos — Edertec OS Pro e Eparts

Este documento é uma referência operacional para futuras alterações. Os dois projetos compartilham o mesmo repositório GitHub, mas devem ser tratados como produtos separados.

## 1. Edertec OS Pro

- Repositório: `ederteccelulares-creator/edertec-os-pro`
- Branch de trabalho/publicação principal: `main`
- Publicação conhecida: GitHub Pages
- URL: https://ederteccelulares-creator.github.io/edertec-os-pro/
- Workflow de publicação: `.github/workflows/deploy-pages.yml`
- Configuração Vite: `vite.config.ts` (base atual conhecida: `/edertec-os-pro/`)

**Quando a solicitação for sobre Edertec OS Pro:** inspecionar a branch `main`, localizar os componentes/estilos do módulo pedido, alterar somente o necessário, executar/verificar build e acompanhar o workflow do GitHub Pages. Não usar o VPS da Eparts para publicar este projeto.

## 2. Eparts

- Repositório: `ederteccelulares-creator/edertec-os-pro` (mesmo repositório GitHub)
- Branch exclusiva conhecida: `eparts-dedicated-workspace`
- Pull request de referência: [#38 — Criar painel exclusivo da Eparts](https://github.com/ederteccelulares-creator/edertec-os-pro/pull/38)
- Infraestrutura de hospedagem destinada à Eparts: Hostinger VPS
- Preview conhecido do PR: https://glossy-darkgoldenrod-salmon-69.hostingersite.com
- Caminho de hospedagem citado no histórico: `/eparts` / `public_html/eparts`

**Quando a solicitação for sobre Eparts:** inspecionar primeiro a branch `eparts-dedicated-workspace` e o PR #38. Manter as telas, regras, catálogo, fornecedores, marcas, pedidos, vendas e demais funções específicas da Eparts nessa área. Não publicar a Eparts na branch principal sem revisão e autorização.

## 3. Limite entre os projetos

- Não misturar componentes, telas, menus, permissões, regras comerciais ou dados de uma empresa com os do outro produto.
- Não fazer commits de Eparts em `main` só porque o repositório é o mesmo.
- Não fazer commits de Edertec OS Pro em `eparts-dedicated-workspace`.
- Não apontar a publicação da Edertec OS Pro para o VPS da Eparts.
- Não apontar a publicação da Eparts para o GitHub Pages da Edertec OS Pro.
- Antes de qualquer migração SQL, conferir explicitamente o projeto Supabase e o ambiente de destino. O histórico do PR #38 menciona migrações Eparts no projeto Supabase compartilhado; portanto, nunca presumir que o banco é separado nem executar SQL sem confirmar o alvo e avaliar impacto.
- Não fazer reset, force-push, merge ou alteração destrutiva sem autorização explícita.

## 4. Procedimento obrigatório antes de alterar

1. Identificar pelo pedido se o alvo é **Edertec OS Pro** ou **Eparts**.
2. Confirmar branch, commit atual e arquivos envolvidos.
3. Conferir se o arquivo/regra é exclusivo ou compartilhado.
4. Fazer a alteração somente na branch correta.
5. Rodar as verificações/build disponíveis.
6. Informar o commit, branch e resultado da publicação; nunca declarar deploy concluído sem confirmação do workflow/ambiente.

## 5. Referência histórica

- Commit-base usado na criação do PR #38: `771e4be2fae571a9660fe4464c427cfa399825a7`.
- Esse commit é uma referência histórica do estado da Edertec OS Pro antes da divergência da branch Eparts. **Não** restaurar `main` para esse commit: a branch principal recebeu alterações posteriores da Edertec OS Pro.
- A branch `eparts-dedicated-workspace` e o PR #38 devem continuar sendo tratados como a linha de trabalho da Eparts até nova decisão.

> Este mapa registra os caminhos conhecidos no momento em que foi criado. Antes de cada tarefa, conferir o estado real do GitHub, da hospedagem e do Supabase, pois branches, commits, URLs e configurações podem mudar.
