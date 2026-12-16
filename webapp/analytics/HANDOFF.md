# ORI Intelligence — handoff técnico (06/12/2026)

Documento de encerramento. Não contém credenciais. Os itens marcados como **informado** vieram do responsável pelo projeto e não foram conferidos nos painéis durante o versionamento.

## 1. Estado de produção

| Item | Estado | Origem |
|---|---|---|
| Coletores Cloudflare, GA4 e Clarity | homologados em produção | informado |
| Evidências finais | 5 collection runs, 38 snapshots, 6 reservas de chamadas Clarity, `collector_isolated = true` | informado |
| Worker `ori-intelligence-collector` | versão `6e0bd12a-6160-4b91-8f09-58dbc1b815ee`, crons definitivos restaurados | informado |
| R01-SEC (upload) | publicada, hotfix `992e6bf` em `main`, upload administrativo funcionando | `main` conferido; funcionamento informado |
| R02-DIG (instrumentação) | commit `9789ef0` em `codex/r02-dig`, **local, não enviado nem publicado** | conferido |

Não foi possível confirmar que o código versionado aqui é byte a byte o da versão `6e0bd12a`. É o estado local do Worker, sem alteração desde 06/12.

## 2. Componentes

| Caminho | Conteúdo |
|---|---|
| `webapp/analytics/worker/` | Worker coletor |
| `webapp/analytics/wrangler.toml` | configuração definitiva |
| `webapp/analytics/migrations/`, `supabase/migrations/0014`–`0016` | SQL; em `analytics/migrations/` há cópias usadas pelos testes e o rollback de ACL |
| `webapp/analytics/activation/*.sql` | preflight e rollbacks |
| `webapp/analytics/tests/`, `webapp/scripts/tests/analyticsHistory.test.mjs` | testes |
| `webapp/src/lib/analytics*.js`, `webapp/src/lib/analytics/contract.js` | contratos e leitor de histórico (o `contract.js` é idêntico ao da R02) |

Agenda (UTC): Clarity `5 4 * * *`, Cloudflare `35 5 * * *`, GA4 `20 8 * * *`. Retenção: 400 dias.

Secrets do Worker (somente nomes): `SUPABASE_URL`, `SUPABASE_COLLECTOR_API_KEY`, `SUPABASE_COLLECTOR_SUBJECT`, `SUPABASE_COLLECTOR_EMAIL`, `SUPABASE_COLLECTOR_PASSWORD`, `CLARITY_EXPORT_API_TOKEN`, `CLOUDFLARE_ANALYTICS_API_TOKEN`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`. Nunca usar a chave administrativa do Supabase no Worker.

As migrações 0014–0016 já foram aplicadas em produção (informado). Não reaplicar.

### Fora do versionamento (permanecem só na máquina local)

- `wrangler.initial.toml`, `.diagnostic.toml`, `.cloudflare-validation.toml`, `.cloudflare-supervised.toml`, `.clarity-supervised.toml`, `.ga4-clarity-supervised.toml`: configurações temporárias.
- `activation/*.ps1`: roteiros pontuais de homologação.

Consequências em um clone limpo:
- o teste `GATE 6.06/L` de `analyticsHistory.test.mjs` falha, porque lê quatro dessas configurações temporárias;
- os documentos `DIG-03-*.md`, que são registros históricos, citam arquivos que não estão no repositório. Os procedimentos deles não substituem este handoff.

## 3. Pendências

### 3.1 Rotacionar o token Clarity (parcialmente exposto) — prioridade alta
1. No projeto Clarity, gerar um novo token de Data Export.
2. Em `webapp/analytics`, cadastrar por entrada interativa, sem passar o valor em argumento, arquivo ou log:
   `npx wrangler secret put CLARITY_EXPORT_API_TOKEN --config wrangler.toml`
3. Revogar o token antigo no Clarity.
4. Conferir a coleta seguinte (04:05 UTC). Evitar chamadas manuais: elas consomem a cota.

Gravar um secret cria uma nova versão do Worker; o identificador `6e0bd12a…` deixará de ser o atual.

### 3.2 Teste HTTP 403 da R01 em produção
Logado como usuário **não administrador**, no console do navegador, no próprio site:

```js
const k = Object.keys(localStorage).find((n) => /^sb-.*-auth-token$/.test(n));
fetch('/api/upload', { method: 'POST', body: new FormData(),
  headers: { Authorization: `Bearer ${JSON.parse(localStorage[k]).access_token}` } }).then((r) => console.log(r.status));
```

Esperado: `403`. Nada é gravado, pois nenhum arquivo é enviado. Se vier `400`, o usuário passou pela checagem de administrador: tratar como falha.

### 3.3 Remover a service-role do Pages
Somente depois do 403 aprovado: remover `SUPABASE_SERVICE_ROLE_KEY` das variáveis do Cloudflare Pages (as funções atuais não a usam) e fazer novo deploy. Depois disso, voltar a um deploy anterior à R01 exige recadastrá-la.

### 3.4 Integrar e publicar a R02 — condicionada
Condições: 3.2 aprovado; política de privacidade aprovada; domínio de produção confirmado em `VITE_ANALYTICS_HOSTNAMES`; no GA4, medição otimizada sem `page_view` por histórico nem coleta além da política; mascaramento do Clarity conforme a política; `VITE_API_URL` vazia no Pages.

Passos:
1. Em `codex/r02-dig`: `git fetch origin` e `git merge --no-ff origin/main` (`main` está em `992e6bf`).
2. Revalidar: esperado 47/47 unitários (inclui os testes de upload do hotfix) e 14/14 no navegador. O Playwright não está no `package.json`.
3. Produção: `VITE_ANALYTICS_ENABLED=true`, `VITE_ANALYTICS_HOSTNAMES=ori.com.br,www.ori.com.br,catalogo.ori.com.br`, `VITE_GA4_MEASUREMENT_ID=G-8QQVHFRJ8L`, `VITE_CLARITY_PROJECT_ID=znxteplcid`, `VITE_ANALYTICS_PREVIEW_UI=false`. Preview: `VITE_ANALYTICS_ENABLED=false`.
4. Push, PR, merge commit e novo build. Não publicar pastas `dist` locais.
5. Testar: nada enviado antes do aceite; coleta após o aceite; revogação; visitante em `/conta` vai ao login; login e PDF.

Rollback: deploy anterior do Pages, ou `VITE_ANALYTICS_ENABLED=false` e novo build.

### 3.5 Aprovação da política de privacidade
O texto revisado (4 de dezembro de 2026) está em `9789ef0`, em `PoliticaPrivacidade.jsx`. Falta a aprovação do responsável.

### 3.6 ORI HUB (`hub.ori.com.br`) — futuro
Não há implementação nem escopo definido neste repositório. Ponto de partida existente: `analyticsHistoryReader.js`; a leitura exige sessão Supabase de administrador ativo.

### 3.7 Cobertura e qualidade dos coletores
- **Instrumentação ainda não publicada:** enquanto a R02 não entrar, salvo outra fonte de tags, os dados de GA4 e Clarity não representam o uso do site atual.
- **Hosts:** o padrão de `collector_policy.public_hosts` não inclui `catalogo.ori.com.br`, aceito pelo Worker. Se a Cloudflare devolver esse host e a política em produção não o tiver, o lote inteiro é rejeitado. Conferir o valor em produção.
- **Clarity:** janelas móveis de 24 h que podem se sobrepor; limite local de 10 chamadas em 24 h; campos de fricção vindos de amostras, a confirmar com valores não nulos. Com a R02, visitas vindas de outro site não são gravadas.
- **Cloudflare:** estimativas de dataset adaptativo (amostragem); agregado de segurança indisponível no plano Free.
- **GA4:** limiares, amostragem e perda de linhas possíveis; usuários diários não somam usuários do mês.
- **Poda:** `prune` roda depois de `finish`; uma exceção nessa etapa não significa que os dados deixaram de ser gravados.
- **Atraso:** o leitor sinaliza `late` após 36 h.
- **Runtime:** o Worker depende da flag `fetch_redirect_error` no `wrangler.toml`. Não removê-la.

### 3.8 Dependências (atualização pontual, sem `npm audit fix` geral)
| Pacote | Travado | Mínimo corrigido |
|---|---|---|
| `react-router` / `react-router-dom` | 7.18.2 | 7.18.5 |
| `vite` | 8.2.2 | 8.2.4 |
| `source-map-js` | 1.2.1 | 1.2.2 |

Nenhuma bloqueia a publicação. O alerta de lentidão por URL maliciosa do React Router se aplica ao navegador do visitante. Não expor o servidor de desenvolvimento do Vite na rede.

## 4. Cuidados com o repositório

- **Não commitar `webapp/functions/api/upload.js` nem `webapp/scripts/tests/upload.test.mjs` da worktree `feature/ori-intelligence`.** São anteriores ao hotfix e reintroduziriam o erro 503. A versão válida é a de `origin/main`.
- `feature/ori-intelligence` parte de `c0aa22e`, atrás de `main`. Ela mantém alterações não commitadas, em parte duplicadas pela R02. Reconciliar antes de qualquer merge ou pull.
- Este commit e o da R02 existem apenas localmente até um push.
- Antes de enviar ao remoto, confirmar que o repositório é privado: há identificadores de infraestrutura e um registro de auditoria de segurança (`SEC-00-auditoria.md`).
- O teste de catálogo de `main` continua desatualizado até a R02 entrar.

## 5. Como testar o backend

Em `webapp`:

```powershell
node --test scripts/tests/analyticsHistory.test.mjs analytics/tests/diagnostic.test.mjs
```

`analytics/tests/operationalAcl.test.mjs` exige PGlite local, indicado em `ORI_PG_ENGINE`. `analytics/tests/storage.sql` é só para banco local vazio.

Publicação do Worker, quando autorizada, em `webapp/analytics`: `npx wrangler deploy --config wrangler.toml`.
