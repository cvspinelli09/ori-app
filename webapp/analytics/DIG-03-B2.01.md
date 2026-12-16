# DIG-03/B2.01 — sequência executável de ativação

Esta entrega prepara somente artefatos locais. Cada gate abaixo exige autorização explícita no momento da execução.

## A–C. Gates, SQL e migrations

| Gate | Operação autorizável | Artefato / aceite |
|---|---|---|
| 1 | Leitura remota do baseline | [gate-1-preflight-readonly.sql](activation/gate-1-preflight-readonly.sql); arquivar saída sanitizada e preencher ACLs, grantors, grant options, roles/permissiveness/expressões das três policies |
| 2 | Hardening | Promover `migrations/0014_operational_acl_hardening.sql` à próxima posição canônica livre somente após o Gate 1. Completar `0014_operational_acl_rollback.sql` com o snapshot; aplicar, smoke tests, rollback em homologação e reaplicar |
| 3 | Analytics | Promover `migrations/0014_analytics_history.sql` como a próxima versão **0015**, sem copiar ambas 0014. Desativação não destrutiva: [0015_analytics_history_rollback.sql](activation/0015_analytics_history_rollback.sql), que conserva histórico |
| 4 | Identidade/Hook | Criar conta Auth técnica e configurar o hook apenas após Gates 1–3 aprovados |
| 5 | Isolamento real | Executar a matriz abaixo com Cron desligado |
| 6 | Worker | Publicar primeiro sem triggers; coleta manual por fonte; habilitar cron somente com novo aceite |

O SQL de Gate 1 é `BEGIN READ ONLY` e não lê dados operacionais. Auth Hook e schemas expostos exigem também evidência do Dashboard/API administrativa: o catálogo PostgreSQL não é autoridade suficiente para configuração de GoTrue.

### Gate 2: critérios pré/pós

Pré: cadeia 0001–0013 confirmada, 0014 livre, snapshot do Gate 1 completo, backup aprovado e nenhum drift concorrente. Pós: catálogo público, lead PDF, famílias, produtos, admin ativo, login/refresh e upload isolado passam; `PUBLIC` não tem `USAGE public`; os papéis listados mantêm apenas o `USAGE` efetivo anterior; SEC-009 usa `is_admin()`; nenhum `CREATE`, `BYPASSRLS` ou membership novo é concedido.

Para upload, publicar isoladamente apenas `functions/api/upload.js` e `scripts/tests/upload.test.mjs` em branch de release, configurar `SUPABASE_UPLOAD_API_KEY` apenas server-side, validar preview e promover somente com autorização. Não incluir o frontend ORI Intelligence.

### Gate 3: critérios pré/pós

Pré: 0014 aprovada, papel coletor sem `USAGE`/`CREATE` em `public`, e 0015 livre. Pós: somente `ori_analytics_ingest` é interface de ingestão; `ori_analytics` continua privado/RLS default-deny; role é `NOLOGIN`, `NOINHERIT`, `NOBYPASSRLS`; não há ACL operacional. O rollback desabilita a policy, remove execução/usage/membership do coletor e preserva snapshots/runs para investigação.

## D–E. Identidade técnica, hook e testes reais

1. Criar pelo Auth uma conta exclusiva de máquina, com e-mail e senha no cofre. Não atribuir metadata como prova de autorização, não criar `profiles` admin/comercial e confirmar o trigger existente: se ele criar profile automaticamente, manter `role=cliente`, nunca usar esse campo como autorização do coletor.
2. Registrar exclusivamente o UUID imutável da conta em `ori_analytics.collector_policy.subject`; manter `enabled=false` até a homologação.
3. Configurar `ori_analytics.collector_access_token(jsonb)` como Custom Access Token Hook. Confirmar que GoTrue o chama como `supabase_auth_admin`, que o hook preserva o evento inteiro para humanos, e que para a conta técnica só altera `claims.role` após sub, método, expiração, policy e isolamento conferirem.
4. Confirmar `authenticator` membro de `ori_analytics_collector`, sem `service_role`, login SQL, bypass, grants `public`, Auth ou Storage. Usar chave publicável apenas como gateway e JWT técnico curto; nunca chave service-role no Worker.
5. Interrupção: desligar Worker/cron, `enabled=false`, remover Hook, revogar sessões da conta técnica e rotacionar senha. Tokens ainda válidos são bloqueados no banco por `active_collector()` ao observar policy/isolation; não confiar somente na expiração.

| Caso | Esperado |
|---|---|
| Login técnico válido | JWT role `ori_analytics_collector`, sub esperado, máximo 15 min |
| RPC ingest autorizada | claim/reserve/finish/prune funcionam só com argumentos válidos |
| Técnico → `public.produtos`, `profiles`, `leads` | 401/403; sem rows nem DML |
| Técnico → Auth/Storage | negado |
| Técnico → tabelas analíticas diretas ou RPC pública | negado |
| Admin ativo | leitura administrativa e operações existentes preservadas |
| Admin inativo/anon/cliente/vendedor | políticas/RPCs administrativas negadas |
| Login/OTP/OAuth/refresh convencional | claims e renovação preservados, sem latência/falha anormal |
| Hook/policy desligados ou UUID divergente | token técnico/ingestão negados |

Se qualquer caso de Hook afetar usuários convencionais, parar Gate 4, remover o hook e migrar a decisão para Hyperdrive: LOGIN dedicado mínimo, TLS validado, pool/limites/custos aprovados, rotação e revogação/drenagem de sessões comprovadas. Não ativar ambas as alternativas.

## F–G. Worker e secrets

Publicação inicial: usar `analytics/wrangler.toml` com `ANALYTICS_COLLECTION_ENABLED=false`, `workers_dev=false`, `preview_urls=false` e **sem** `[triggers]` no arquivo passado ao primeiro deploy. Depois de smoke manual, adicionar os cron UTC já versionados: Clarity `5 4 * * *`, Cloudflare `35 5 * * *`, GA4 `20 8 * * *`.

Secrets no cofre, sem valores em repositório/VITE/logs: `SUPABASE_URL`, `SUPABASE_COLLECTOR_API_KEY`, `SUPABASE_COLLECTOR_SUBJECT`, `SUPABASE_COLLECTOR_EMAIL`, `SUPABASE_COLLECTOR_PASSWORD`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `CLARITY_EXPORT_API_TOKEN`, `CLOUDFLARE_ANALYTICS_API_TOKEN`. Variáveis não secretas devem ser revisadas contra policy/escopos/hosts antes de deploy. Não publicar comando algum nesta etapa.

## H. R01 isolado

Criar uma branch curta a partir de `main`; selecionar somente `src/lib/analytics/`, `src/components/AnalyticsPrivacy.jsx`, `src/styles/analytics-privacy.css`, integrações de páginas públicas e `scripts/tests/analytics.test.mjs`/`analytics.browser.mjs`. Definir somente IDs públicos GA4/Clarity como variáveis de Pages, testar preview isolado, consentir/revogar e verificar navegação/eventos. Não levar Worker, SQL, screens, dados ou frontend ORI incompleto. Conferir antes que o preview não herde secrets de produção e que o deploy automático da branch não aponte ao domínio de produção.

## I–J. Bloqueadores e Git

Bloqueadores: snapshot Gate 1 ainda não coletado; versão/número canônico remoto ainda não confirmado; Auth Hook/PostgREST/GraphQL/Storage reais não homologados; decisão/limites do plano ainda a verificar; sem autorização para qualquer controle remoto. Branch final `feature/ori-intelligence`, HEAD `c0aa22e`; alterações acumuladas foram preservadas. Sem commit, push, merge, deploy ou operação remota.
