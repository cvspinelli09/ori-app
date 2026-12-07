# DIG-03/GATE 4.05 — procedimento de provisionamento técnico

Este documento é executável **somente após autorização remota**. Não execute nesta rodada. A conta proposta é `analytics-collector@ori.com.br`; ela não recebe profile, policy habilitada, Hook, Worker ou sessão neste gate.

## Pré-condições e custódia

1. Operador em estação administrativa confiável, projeto Supabase correto confirmado visualmente e cofre aberto apenas para a sessão.
2. Obter a chave administrativa no cofre em variável de processo efêmera; nunca em arquivo, histórico, Worker, `wrangler.toml`, `VITE_*`, terminal gravado ou relatório.
3. Confirmar em Authentication > Users que não há conta com o e-mail exato nem conta técnica com `app_metadata.ori_identity=analytics_collector`. Se houver colisão, **parar**: comparar UUID/metadata com o runbook, não sobrescrever nem reutilizar a conta.
4. Confirmar `ori_analytics.collector_policy` vazia e Auth Hook desativado. A criação abaixo não deve chamar password sign-in, OTP, refresh ou API de ingestão.

## Criação pela API administrativa oficial

Usar `POST https://<project-ref>.supabase.co/auth/v1/admin/users` com `apikey` e `Authorization: Bearer` da chave administrativa, `Content-Type: application/json`, e este corpo — substituindo a senha apenas na memória:

```json
{
  "email": "analytics-collector@ori.com.br",
  "password": "<random-32-bytes-base64url>",
  "email_confirm": true,
  "app_metadata": { "ori_identity": "analytics_collector" },
  "user_metadata": {}
}
```

Gerar a senha com CSPRNG no processo administrativo e passá-la diretamente ao cofre do Worker como `SUPABASE_COLLECTOR_PASSWORD`; não imprimi-la. A API administrativa é a única via de criação: não inserir diretamente em `auth.users`. `email_confirm=true` evita convite/fluxo por e-mail; `createUser` administrativo não inicia sessão por si só.

## Validação imediata, sem login técnico

Da resposta administrativa, reter somente o UUID em registro operacional restrito. Confirmar:

- e-mail exatamente esperado, confirmado;
- `app_metadata.ori_identity=analytics_collector` e `user_metadata` vazio;
- `last_sign_in_at` vazio e nenhuma sessão criada;
- consulta SQL administrativa **somente leitura** retorna ausência de `public.profiles` para o UUID;
- não há linha em `ori_analytics.collector_policy` ainda.

O UUID só será gravado posteriormente em `collector_policy.subject`, com `enabled=false`, no gate que autorizar configuração do Hook. O Hook valida UUID/policy/claims; `app_metadata` serve apenas para suprimir o profile técnico. Usuários não podem editar `app_metadata`; não usar `user_metadata` para autorização.

## Secrets esperados pelo Worker

| Nome | Destino | Observação |
|---|---|---|
| `SUPABASE_URL` | Worker secret | origem HTTPS do projeto |
| `SUPABASE_COLLECTOR_API_KEY` | Worker secret | chave **publicável** de gateway, nunca administrativa |
| `SUPABASE_COLLECTOR_SUBJECT` | Worker secret | UUID retornado, sem outros identificadores |
| `SUPABASE_COLLECTOR_EMAIL` | Worker secret | e-mail técnico |
| `SUPABASE_COLLECTOR_PASSWORD` | Worker secret | senha CSPRNG; nunca logar |

Segredos de fornecedores (`GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, `CLARITY_EXPORT_API_TOKEN`, `CLOUDFLARE_ANALYTICS_API_TOKEN`) permanecem fora deste procedimento. A chave administrativa é estritamente da estação/cofre de provisionamento e nunca é incluída no Worker.

## Contingência e risco residual

Se a API retornar conflito, metadata inesperado, profile criado, sessão prévia ou qualquer erro: parar e não tentar login. Se a conta já tiver sido criada em estado incorreto, desabilitar primeiro policy/Hook (se existentes), revogar sessões e usar a API administrativa `deleteUser` conforme autorização; apagar a credencial do cofre. A exclusão invalida refresh tokens, mas JWTs são stateless até expirar; como Hook/policy permanecem desligados, não há capacidade de coletor nesse intervalo.

Sem Hook, a conta só receberia o papel padrão `authenticated` ao fazer login — o que este gate proíbe. Mesmo nesse papel, ela não tem profile ativo/admin, não recebe o papel coletor e RLS/predicados negam operações protegidas; ela ainda pode alcançar recursos publicamente acessíveis como qualquer visitante. Esta é a razão para manter senha no cofre, não iniciar sessão e completar o Gate do Hook antes de qualquer Worker.

Referências: [Supabase user metadata](https://supabase.com/docs/guides/auth/managing-user-data), [createUser administrativo](https://supabase.com/docs/reference/javascript/auth-admin-createuser), [deleteUser administrativo](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser).
