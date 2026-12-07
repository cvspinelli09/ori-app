# DIG-03/GATE 4.03 — identidade técnica do coletor

## Solução

A candidata canônica `0016_collector_identity_provisioning.sql` substitui somente `public.handle_new_user()`. Quando `auth.users.raw_app_meta_data.ori_identity` for exatamente `analytics_collector`, o trigger não cria linha em `public.profiles`. Para qualquer outro cadastro, inclusive um usuário que inclua essa chave em `raw_user_meta_data`, o comportamento convencional é preservado: profile `cliente`, ativo, criado pelo trigger existente.

`raw_app_meta_data` deve ser escrito exclusivamente por operação Auth privilegiada. Não é a autorização do coletor: o Hook continua a exigir o UUID imutável em `ori_analytics.collector_policy.subject`, `enabled=true`, claims corretas e isolamento. Sem policy, Hook ou role emitido, a conta técnica é uma sessão authenticated inerte, não coletora.

## Arquivos e hashes

| Artefato | SHA-256 |
|---|---|
| [0016 candidata](../../supabase/migrations/0016_collector_identity_provisioning.sql) | `A478F860682D2EC836C16618475B0C9AA79F79D5EA0878C8B88887CED0359DAA` |
| [rollback 0016](activation/0016_collector_identity_provisioning_rollback.sql) | `72242601FCD0AC1764F38F22813F2EA126AFD33324C0948F5771320E82EF6FC8` |
| fixture dirigido | `tests/operationalAcl.test.mjs` |

## Matriz de permissões

| Identidade | Profile | `is_active_user` / `is_admin` | ingestão |
|---|---|---|---|
| Usuário convencional | cliente ativo | true / false | negada |
| Usuário que declara metadata editável | cliente ativo | true / false | negada |
| Conta técnica com app metadata | ausente | false / false | negada até policy + Hook |
| Coletor Hook válido | ausente | false / false | somente RPCs de ingestão |
| Hook desligado/rejeitado | ausente | false / false | negada |

`authenticated` mantém apenas grants operacionais preexistentes; RLS/predicados negam à conta técnica sem profile ativo as operações protegidas. Ela não recebe `service_role`, `BYPASSRLS`, membership de coletor, acesso direto a schemas/tabelas analíticos ou leitura `analytics_read`.

## Testes

PGlite 0.3.16/PostgreSQL 17.5: **1/1 passou**. O teste executa a 0016 real e prova: cadastro convencional; tentativa de autodeclaração em metadata editável; ausência de profile técnico; `is_admin=false`, `is_active_user=false`; negação de seleção operacional; contratos 0014/0015 e desativação analítica preservados.

## Ativação e contingência

Após autorização remota: aplicar 0016; criar a conta pelo Auth privilegiado com `raw_app_meta_data` administrativo; confirmar ausência de profile; inserir UUID/escopos na policy com `enabled=false`; configurar/testar Hook; somente então habilitar policy em teste controlado. Para interrupção: desabilitar policy, remover/desativar Hook, revogar sessões e rotacionar credencial. O rollback 0016 restaura o trigger convencional; ele não remove contas existentes nem cria perfil retroativamente.

## Riscos e parecer

O modelo depende da garantia Supabase de que `raw_app_meta_data` não é editável pelo usuário; confirmar isso no Gate remoto. Também confirmar fluxo de refresh e falhas do Hook. **APTO para homologação remota**, não para ativação em produção sem esses testes reais.
