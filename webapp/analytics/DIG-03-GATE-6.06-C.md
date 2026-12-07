# DIG-03/GATE 6.06/C — diagnóstico supervisionado

## Hipótese priorizada

`runCollection` construía `supabaseStorage(env, fetcher)` como argumento padrão. Em JavaScript, essa expressão é avaliada antes do corpo da função. Portanto, uma falha de validação de URL ou binding do coletor interrompia a invocação antes da validação de fonte e antes de qualquer `fetch`. Isto é compatível com duas exceções, zero subrequests e ausência de registros no Supabase.

A construção do storage foi movida para depois da validação da fonte, do `scheduledTime` e do escopo. O comportamento de rejeição e os critérios de validação não foram flexibilizados.

## Modo diagnóstico

`ANALYTICS_DIAGNOSTIC_MODE=true` faz `scheduledCollection` produzir somente um objeto JSON booleano com:

- correspondência de cron e quantidade de fontes correspondentes;
- habilitação da coleta e validade numérica de `scheduledTime`;
- presença, whitespace e formato dos bindings; e
- etapa `storage_initialization` e código sanitizado quando a inicialização falhar.

Não há chamadas a fornecedores, login, RPC, escrita no Supabase, nem valores, comprimentos, hashes ou respostas brutas nos logs. `wrangler.diagnostic.toml` programa somente `17 3 * * *`, cron que não coincide deliberadamente com os três crons de fonte.

## Procedimento sujeito a autorização

1. Revisar o diff e publicar **somente** com `wrangler.diagnostic.toml`; não usar `wrangler.toml` nesta etapa.
2. Aguardar uma invocação do cron temporário e coletar exclusivamente o JSON `ori_analytics_diagnostic` dos logs persistentes.
3. Interpretar os booleans: qualquer `false` em presença/formato/URL, ou `storageInitialization: "configuration"`, identifica o binding a corrigir sem expor seu conteúdo. `matchingCronCount: 0` é esperado para este cron temporário.
4. Restaurar imediatamente a configuração definitiva publicando novamente `wrangler.toml`, que repõe exatamente os três crons produtivos e remove o cron temporário.
5. Confirmar nos logs que `ANALYTICS_DIAGNOSTIC_MODE` não está ativo antes de qualquer nova coleta.

O publish e a restauração exigem autorização explícita. Não há endpoint HTTP público em nenhuma das configurações.
