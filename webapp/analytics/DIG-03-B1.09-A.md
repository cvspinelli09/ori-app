# DIG-03/B1.09-A — encerramento da ressalva PGlite

## A–C. Causa, solução e resultados

`@electric-sql/pglite` não constava de `webapp/package.json` nem de `package-lock.json`; por isso não havia `node_modules/@electric-sql/pglite/dist/index.js` e a variável `ORI_PG_ENGINE` não podia ser definida. A investigação do cache npm encontrou `0.2.17` e `0.3.16`. A primeira foi descartada porque reporta PostgreSQL 16.4. A versão isolada `@electric-sql/pglite@0.3.16`, instalada somente em `%TEMP%/ori-b109a-pglite-0316`, reportou **PostgreSQL 17.5** e foi usada nos testes. Nenhum manifesto, lockfile ou `node_modules` de produção foi modificado.

| Execução | Resultado |
|---|---:|
| `operationalAcl.test.mjs` (PGlite/PostgreSQL 17.5) | 1/1 passou |
| `analyticsHistory.test.mjs`, `analytics.test.mjs`, `upload.test.mjs` | 48/48 passaram |
| Suíte complementar total | **49/49 passaram** |
| `npm run build` | passou; aviso preexistente de chunk >500 kB |
| `git diff --check` | passou |

## D. Evidência de migração/rollback/reaplicação

O ensaio PGlite aplica 0001–0013, prepara roles e fixtures sintéticos, e então:

1. comprova que a 0015 analítica falha antes do hardening por isolamento do coletor;
2. comprova que 0014 aborta e faz rollback transacional diante de default global incompatível;
3. aplica 0014: confirma remoção dos privilégios excessivos, `PUBLIC USAGE` revogado, `USAGE` explícito dos papéis gerenciados e três policies SEC-009 baseadas em `is_admin()`;
4. confirma ativo versus administrador inativo, cliente, vendedor e anônimo, incluindo INSERT/UPDATE/DELETE em `catalogo_linhas`;
5. executa o rollback candidato, restaura o snapshot sintético de ACLs/funções/policies e confere semântica do baseline;
6. reaplica 0014 e confirma retorno determinístico do hardening; por fim aplica a candidata analítica e confirma que o coletor não acessa `public.profiles` nem `public.leads`.

O snapshot no ensaio representa o export somente leitura obrigatório em Supabase: acl/grantor/grant-option de schema, tabelas, sequências, funções/defaults, mais definitions/roles/permissiveness das policies. O arquivo de rollback não deve ser executado em produção enquanto esses valores não forem materializados no procedimento aprovado.

## E. Ressalvas remanescentes

O teste é PostgreSQL 17.5 isolado, não Supabase. Ainda exigem homologação autorizada: ACLs/grantors reais, PostgREST/GraphQL, Auth Hook, roles e event triggers gerenciados, R2/Pages e configurações de schema exposto. Não há dados reais, backup, SSD, conexão remota, deploy, commit ou alteração de produção nesta rodada.

## F. Recomendação de conexão

Manter **Supabase Auth com Custom Access Token Hook (A)** como caminho recomendado: identidade curta e dedicada, role mínimo, TLS/pooling gerenciados, sem credencial PostgreSQL LOGIN no Worker. Homologar antes o Hook, role switching e limites do plano. **Cloudflare Hyperdrive (B)** permanece alternativa se A for inviável; tem bom isolamento com papel SQL mínimo, mas introduz credencial SQL, rotação, pooling/limites e custo operacional adicionais. Nenhuma alternativa foi ativada.

## G. DIG-03/B2 proposto

1. **Exige autorização:** coleta remota somente de leitura do baseline de ACLs/policies e confirmação da numeração livre; completar o rollback com o snapshot assinado.
2. **Exige autorização:** promover 0014 e renumerar/promover a candidata analítica como 0015; aplicar em homologação, nunca diretamente em produção.
3. **Exige autorização:** escolher A ou B, configurar cofre/identidade/Hook ou Hyperdrive e testar PostgREST real com Cron desligado.
4. **Exige autorização posterior:** deploy do Worker sem rota pública, secrets no cofre, coleta manual supervisionada e reconciliação.
5. **Exige autorização posterior específica:** habilitar Cron e a policy do coletor após aceite de B3.

## H. Estado final

Branch `feature/ori-intelligence`; HEAD `c0aa22e96575422bc86d4d39d087a5acf4c0d8a1`. Todas as alterações locais anteriores foram preservadas. Os arquivos B1.09/B1.09-A permanecem em `webapp/analytics/`, diretório já não rastreado; não houve commit, push, merge ou deploy.

Classificação: **APROVADA COM RESSALVAS** — a ressalva de execução PGlite foi encerrada; as ressalvas restantes são exclusivamente de homologação Supabase remota, não autorizada nesta missão.
