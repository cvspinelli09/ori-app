# DIG-03/GATE 5.03/B + GATE 6.01

## Artefatos locais

- `activation/GATE-5.03-B-real-homologation.ps1`: não executado; roteiro de homologação real.
- `wrangler.initial.toml`: publicação inicial sem `triggers.crons`, Worker desligado e sem URLs de preview.

## Homologação real

O script recupera a senha técnica somente por `CredRead`, usa apenas a chave publicável fornecida no ambiente de execução e autentica pelo fluxo de senha. Ele verifica `role=ori_analytics_collector`, expiração positiva e reporta evidências sanitizadas. A RPC inválida usa corpo vazio, que não contém os parâmetros mínimos e não deve gravar. As demais chamadas esperam negação para `public`, schema privado analítico, `analytics_read` e ingestão sem JWT.

Não executar até autorização. Ao final, descartar o token e as referências em memória; não salvar a saída se ela contiver resposta não sanitizada.

## Publicação inicial supervisionada

Pré-condições: confirmação da zona de tempo GA4; secrets instalados; homologação real aprovada. A confirmação deve registrar que a propriedade `567368701` usa `America/Sao_Paulo` antes de trocar `GA4_PROPERTY_TIME_ZONE` no arquivo inicial.

```powershell
cd webapp/analytics
npx wrangler deploy --config wrangler.initial.toml
```

O Worker não possui handler `fetch`; não há endpoint HTTP público. `ANALYTICS_COLLECTION_ENABLED=false` e não há cron no arquivo inicial, portanto a publicação não coleta dados.

## Secrets de Worker

| Secret | Origem segura |
|---|---|
| `SUPABASE_URL` | configuração pública do projeto |
| `SUPABASE_COLLECTOR_API_KEY` | chave publicável |
| `SUPABASE_COLLECTOR_SUBJECT` | UUID técnico validado |
| `SUPABASE_COLLECTOR_EMAIL` | identidade técnica |
| `SUPABASE_COLLECTOR_PASSWORD` | Credential Manager, transferência manual segura |
| `CLARITY_EXPORT_API_TOKEN` | cofre do fornecedor |
| `CLOUDFLARE_ANALYTICS_API_TOKEN` | token restrito de leitura |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | cofre da conta de serviço |

Nunca usar a chave administrativa do Supabase no Worker. Para cada secret, usar entrada interativa `npx wrangler secret put NOME`; não usar argumentos, `.env`, clipboard persistente ou logs.

## Primeira execução e cron posterior

Após autorização, instalar secrets e publicar com `wrangler.initial.toml`. A primeira coleta supervisionada não é disparada ao mudar uma variável: usar o teste de evento agendado do painel Cloudflare para invocar `scheduled` manualmente, selecionando um dos cron strings homologados, enquanto `wrangler tail` acompanha somente o Worker. Esse teste não cria endpoint HTTP público nem habilita triggers persistentes. Só então, com evidência aprovada, definir `ANALYTICS_COLLECTION_ENABLED=true` e publicar a configuração aprovada.

A ativação dos três crons requer autorização separada: copiar o bloco `[triggers]` de `wrangler.toml` para uma configuração aprovada e publicar novamente. Os cron homologados são Clarity `5 4 * * *`, Cloudflare `35 5 * * *` e GA4 `20 8 * * *` (UTC).

## Testes locais

Não há operação remota nesta rodada. Executar `powershell -File activation/GATE-5.03-B-real-homologation.ps1 -SelfTest -CollectorSubject 11111111-1111-1111-1111-111111111111`, além de `node --check worker/index.js` e `node --check worker/storage.js`. O modo `SelfTest` cobre claims válidos, claims negados, negação HTTP simulada e falha de comunicação simulada; não acessa cofre ou rede.
