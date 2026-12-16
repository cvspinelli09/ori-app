# DIG-03/B2.02/GATE 1.08 — reconciliação definitiva da 0014

## Entrega

- [Migration 0014](migrations/0014_operational_acl_hardening.sql) permanece a candidata de hardening.
- [Rollback 0014](migrations/0014_operational_acl_rollback.sql) agora é executável: não contém placeholders, restaura o baseline confirmado de schema, tabelas, defaults, funções e as três policies SEC-009.
- A suíte [operationalAcl.test.mjs](tests/operationalAcl.test.mjs) executa os arquivos SQL reais, sem implementação auxiliar de rollback.

## Resultado

PGlite `0.3.16` / PostgreSQL `17.5`, em diretório temporário isolado: **1/1 teste passou**. O ensaio aplica 0001–0013, reproduz o baseline confirmado, aplica 0014, executa o rollback SQL real, confere a reconciliação e reaplica 0014. Também prova abortar diante de default global incompatível, preserva funções/RLS/RPCs e valida isolamento do coletor antes/depois do hardening.

## Baseline restaurado

- `PUBLIC USAGE` em `public`; grants explícitos originais de `postgres`, `anon`, `authenticated` e `service_role` não são revogados.
- Os nove papéis gerenciados adicionados pela 0014 são os únicos removidos no rollback; `ori_backup_reader` não é mencionado.
- Nas 11 tabelas confirmadas, `anon` e `authenticated` recuperam apenas `TRUNCATE`, `TRIGGER`, `MAINTAIN` e `REFERENCES`; `catalogo_familias_produtos` e as sequências não são tocadas.
- Os defaults de `postgres/public/TABLE` recuperam apenas `Dxtm` para `anon` e `authenticated`; nenhum default global ou de `supabase_admin` é modificado.
- As três policies são recriadas como `PERMISSIVE TO authenticated` com a expressão remota confirmada. A leitura pública fica intocada.

## Limitação literal de ACL de função

O baseline possui `proacl IS NULL` para as funções listadas. PostgreSQL não oferece DDL suportada para gravar diretamente `pg_proc.proacl=NULL`; não alteramos catálogos internos. O rollback remove os grants explícitos da 0014 e restitui `EXECUTE` efetivo de `PUBLIC`. Logo, a semântica é restaurada, mas a representação textual poderá ser ACL explícita equivalente em vez de `NULL`. A RPC `salvar_catalogo_familia` não é alterada.

## Procedimento futuro, sujeito a nova autorização

1. Executar [GATE 1 read-only](activation/gate-1-preflight-readonly.sql) e confirmar novamente o snapshot fornecido.
2. Copiar a candidata 0014 para a primeira posição canônica livre; não inventar histórico remoto.
3. Em homologação autorizada, executar 0014, smoke tests, o rollback 0014 e reaplicar 0014. Se qualquer precheck abortar, não prosseguir.
4. Em produção, somente após aceite específico: backup aprovado, aplicar 0014, executar os pós-checks e validar catálogo, famílias, produtos, PDF, painel, login/refresh e upload isolado.

Nenhuma migração remota, alteração de 0015, commit, push, merge ou deploy ocorreu nesta rodada.
