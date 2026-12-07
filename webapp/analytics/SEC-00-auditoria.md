# SEC-00 — Auditoria integrada de segurança

**Escopo:** código local e 13 requisições anônimas, sequenciais, de baixa frequência à produção em 05/12/2026. Não houve autenticação, POST, upload, envio de formulário, coleta de registros, exploração ou alteração remota.

## A. Resumo executivo

Não foi confirmado P0. A superfície pública está atrás de Cloudflare e o upload local tem controles de autorização/validação robustos. Há um **P1 confirmado de hardening de cabeçalhos**: as respostas públicas observadas não incluem HSTS, CSP, `frame-ancestors`/X-Frame-Options ou Permissions-Policy. Há também riscos P2 relevantes: catálogo projetado como público e paginado (possível extração automatizada sem SEC-03), endpoint de contato local sem controle antiabuso visível e CORS `*` em respostas públicas. A produção não pôde ser vinculada criptograficamente à worktree; handlers API observados por HEAD/OPTIONS retornaram fallback SPA/405, portanto sua publicação efetiva permanece não verificada.

## B–C. Inventário e matriz de evidências

| Área / evidência sanitizada | Estado | Classe | Resultado |
|---|---|---:|---|
| HTTPS; servidor Cloudflare; 10/10 HEAD públicos 200 | Produção | P3 | PASS |
| `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` | Produção | P3 | PASS |
| HSTS, CSP, proteção de framing e Permissions-Policy ausentes nas 10 respostas | Produção | P1 | FAIL |
| `Access-Control-Allow-Origin: *` em páginas; OPTIONS anônimo de duas APIs 405 + ACAO `*` | Produção | P2 | PARCIAL |
| `/.well-known/security.txt` devolve fallback HTML, não security.txt | Produção | P3 | FAIL |
| `/admin` retorna shell SPA | Produção | P3 | PASS: esperado para SPA; autorização de dados não comprovada pelo edge |
| `/api/upload` e `/api/contact` em HEAD devolvem shell; OPTIONS 405 | Produção | P2 | NÃO VERIFICADO: não confirma handler/deploy/métodos POST |
| Upload local: Bearer válido, Auth, `is_admin`, limite 8 MiB, formatos/diretórios allowlist, falha sanitizada | Local | P1 | PASS local; NÃO VERIFICADO em produção |
| Contato local: escaping HTML; sem rate limit/Turnstile/limite de payload no handler | Local | P2 | PARCIAL |
| RLS/ACL locais e teste PostgreSQL 17.5 de isolamento | Local | P1 | PASS local; NÃO VERIFICADO em produção nesta auditoria |
| `ProtectedRoute` bloqueia UI por sessão, profile ativo e role | Local | P2 | PASS como UX; autorização de dados depende de RLS/RPC |
| Catálogo: `SELECT` público e paginação no cliente | Local | P2 | PASS funcional; risco comercial de extração não mitigado |
| Segredos: variáveis VITE somente URL/chave anon/IDs públicos; secrets server-side/Worker referenciados por nome | Local | P1 | PASS estático, sem valores encontrados |
| Source maps/configs públicos em `dist`/`public` local | Local | P3 | PASS para arquivos examinados |
| `npm audit --omit=dev` | Local | P2 | NÃO VERIFICADO: endpoint npm de advisories indisponível |
| `innerHTML` em PDF | Local | P2 | PARCIAL: requer revisão de origem/encoding de cada campo em ambiente isolado; exploração não autorizada |

## D. Vulnerabilidades confirmadas

### SEC-00-01 — P1: cabeçalhos de defesa ausentes

Produção respondeu sem HSTS, Content-Security-Policy, X-Frame-Options/CSP `frame-ancestors` e Permissions-Policy nas rotas públicas observadas. Isso reduz defesa em profundidade contra downgrade, clickjacking e impacto de XSS futuro. Recomendação: configurar no Cloudflare/Pages após homologação, iniciando CSP em report-only; validar recursos de terceiros antes de enforcement.

### SEC-00-02 — P3: security.txt não publicado

O GET de `/.well-known/security.txt` retornou o HTML da SPA. Publicar `security.txt` estático com canal de reporte, política e expiração.

## E–G. Riscos potenciais, catálogo e isolamento

- **P2 antiabuso de contato:** o código local escapa conteúdo de e-mail, mas não mostra rate limiting, Turnstile, limitação de tamanho ou mecanismo de reputação. Não enviamos formulário; eficácia de produção não foi testada.
- **P2 extração de catálogo:** leitura pública é um requisito atual; paginação reduz transferência por chamada, não impede automação. Não extraímos catálogo. SEC-03 deve definir quota por IP/sessão, desafios progressivos, limites de página/cursor, cache e telemetria de abuso, sem bloquear navegação legítima.
- **P2 autorização no cliente:** guards React são adequados para navegação, mas não são fronteira de segurança. O isolamento real depende de RLS, ACL e RPCs. A 0014 foi declarada aplicada/homologada pelo responsável, mas esta auditoria não fez consultas Supabase nem recuperou dados; classificar produção como NÃO VERIFICADO.
- **P2 XSS potencial:** há uso de `innerHTML` na geração de PDF. Não foi demonstrada injeção; confirmar se todos os valores interpolados são gerados localmente ou escapados antes de qualquer correção.

## H. Local versus produção

O repositório está em `feature/ori-intelligence` / `c0aa22e`, porém possui alterações acumuladas e não rastreadas, inclusive `webapp/analytics/`; isso impede afirmar que produção corresponde ao estado local. Produção mostrou Cloudflare, shell SPA, cache público e os cabeçalhos citados. Ela não expôs prova observável dos handlers, RLS, versões SQL, WAF, rate limiting, Auth ou Storage. Nenhuma ausência de evidência foi tratada como segurança.

## I–J. Cobertura futura e ORI HUB

| Iniciativa | Mitiga | Não substitui |
|---|---|---|
| SEC-01 perimetral | WAF, rate limiting, cabeçalhos, bot signals | RLS/ACL/RPC e validação server-side |
| SEC-02 Turnstile | spam/abuso de contato, login e fluxos sensíveis | rate limiting e validação de payload |
| SEC-03 catálogo | scraping/enumeração comercial | decisão sobre quais campos devem ser públicos |
| ORI HUB | separação de domínio, sessão e autorização estratégica | hardening do site público e isolamento no banco |

Para `hub.ori.com.br`: domínio/origin separado, projeto/cliente Auth separado ou boundaries explícitas, cookies/sessões com escopo mínimo, CSP própria, RBAC/ABAC server-side, auditoria de ações estratégicas e nenhuma confiança em role armazenada no browser.

## K. Plano priorizado

1. **P1, baixo esforço:** HSTS, CSP report-only, `frame-ancestors`, Permissions-Policy, `security.txt`; validar em preview.
2. **P2, médio:** SEC-02 no contato (Turnstile, quota/limites server-side e observabilidade); teste isolado de falhas.
3. **P2, médio/alto:** SEC-03 (política comercial do catálogo, quota, detecção e resposta progressiva); medir falsos positivos.
4. **P2, médio:** revisar os trechos de `innerHTML` com dados reais sintéticos e remover/encodar onde necessário.
5. **P2, baixo:** repetir `npm audit` quando o serviço estiver acessível e integrar verificação de dependências no CI.
6. **P1, antes de funções administrativas novas:** homologar com sessão autenticada de teste em ambiente isolado RLS/RPC/Storage/Upload; não realizar em produção sem autorização específica.

## L. Parecer

**APROVADA COM RESSALVAS.** Não há evidência desta auditoria de vazamento de segredo ou acesso anônimo a dados privados. A produção requer hardening de cabeçalhos como prioridade P1 e proteção antiabuso/anti-extração como P2. A autorização de dados em produção e a publicação real dos handlers continuam não verificadas, por desenho conservador do escopo.

### Metodologia reproduzível

Executar `curl -I` sequencial contra `/`, `/login`, `/admin`, `/catalogo`, `/api/upload`, `/api/contact`, `robots.txt`, `sitemap.xml`, `security.txt` e `/assets/`, aguardando ao menos 2 s; interromper em challenge, 429 ou 5xx. Fazer GET apenas de `security.txt` para distinguir fallback HTML. Executar OPTIONS sem corpo para os dois endpoints. Total desta execução: 13 requisições, sem concorrência.
