# DIG-03/GATE 6.06/L — correções pós-auditoria e runbook atualizado

Implementação local. Nada foi publicado, versionado ou alterado no Supabase/secrets.

## Correções aplicadas

| Item | Correção |
|---|---|
| B1 | `worker/index.js`: `finish(id, ...)` passou a `finish(runId, ...)`. Referências auditadas: `claim` (`runId`), `reserveClarity` (`runId`), `finish` (`runId`); `id` só existe como injeção de teste. |
| Compat. | `compatibility_flags = ["fetch_redirect_error"]` nos cinco TOML (`wrangler.toml`, `.initial`, `.diagnostic`, `.cloudflare-supervised`, `.cloudflare-validation`). `compatibility_date` continua `2026-11-01`. `redirect: 'error'` em `core.js` preservado. |
| Instrumentação | `core.js` ganhou `errorClass()`: allowlist fixa (`TypeError`, `RangeError`, `SyntaxError`, `ReferenceError`, `URIError`, `EvalError`, `AbortError`, `TimeoutError`, `Error`, `CollectionError`), demais valores viram `other`. Os traces `requestError` e `exception` incluem `errorClass`. Sem mensagem, stack ou valores. |

## Não alterado por decisão do responsável

- **B2 (hosts):** Worker e SQL intactos. O Worker aceita `catalogo.ori.com.br`; o padrão de `collector_policy.public_hosts` não. Se a Cloudflare devolver esse host, `valid_payload` rejeita o lote inteiro. **Pré-condição da coleta supervisionada:** o responsável confirma `public_hosts` em produção.
- **B3 (JWT):** a validação de `exp` não foi flexibilizada.

## Achados documentados

- **B4:** `prune` roda depois de `finish`. Falha na poda faz a invocação lançar mesmo com os dados gravados. Aceito; interpretar exceção `prune` com `finish` já concluído como dados persistidos.
- **B5:** o `DIG-03-GATE-6.06-C.md` cita o cron diagnóstico `17 3 * * *`; o `wrangler.diagnostic.toml` usa `8 13 * * *` (o executado em 06/12/2026, 13:08 UTC).
- **B6:** `webapp/analytics/` não está rastreado pelo git; o HEAD `c0aa22e` não contém o Worker. A publicação não é reproduzível a partir de um commit até o versionamento (fora desta missão).

## Estado das evidências

- As duas exceções iniciais (0 subrequests) não têm causa raiz comprovada. Hipótese principal: `redirect: 'error'` sem a flag, rejeitado pelo runtime com `compatibility_date` anterior a 2026-12-22. Hipótese secundária: o storage construído como argumento padrão (já corrigido em 6.06/C).
- A resolução de fonte por cron real nunca foi observada em produção (o diagnóstico usou cron sem correspondência).
- Na coleta supervisionada, `ANALYTICS_OPERATIONAL_TRACE=true` mostra `errorClass` em qualquer falha de `fetch`, o que distingue `TypeError` do runtime de erros de rede.

## Procedimento da coleta Cloudflare supervisionada (não autorizada nesta missão)

1. Confirmar `collector_policy.public_hosts` (B2).
2. Usar `wrangler.cloudflare-supervised.toml`, com o cron imediato e o mesmo valor em `CLOUDFLARE_CRON_UTC`.
3. Acompanhar os logs `ori_analytics_operation`: `cron_resolution` com `matchingCronCount: 1`, `supabase_auth` com `httpStatus`, claim, finish e `result`.
4. Em falha, ler `errorClass` e `request`.
5. Restaurar `wrangler.toml` após a execução.
