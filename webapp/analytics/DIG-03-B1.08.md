# ORI Intelligence — DIG-03/B1.08

## A–B. Preflight e confronto com produção

Auditoria remota fornecida pelo responsável em 04/12/2026. A execução desta entrega foi local na raiz Git ori-demo, aplicação webapp, branch feature/ori-intelligence e HEAD c0aa22e. O preflight encontrou índice vazio, 15 arquivos rastreados modificados e 47 não rastreados.

| Evidência do responsável | Confronto no workspace e encaminhamento |
|---|---|
| USAGE de PUBLIC no schema public | 0003 e 0004 já concedem USAGE ao Data API e service_role. A migração analítica, em collector_isolated, bloqueia qualquer USAGE ou CREATE efetivo do coletor em schemas de aplicação além do ingress. A correção retira o USAGE genérico de public depois de garantir os papéis necessários. Outros schemas precisam passar pela mesma verificação de isolamento antes da fase analítica. |
| Nenhuma ACL direta de PUBLIC em tabelas, views, sequências nem colunas. RLS nas 12 tabelas, nenhuma com FORCE | A correção preserva RLS, ownership, SELECT/INSERT/UPDATE/DELETE, políticas, triggers e ACLs de sequências. As migrações 0001–0013 têm parte do DDL canônico. Tabelas de famílias e linhas e o helper gerenciado não dispõem de DDL canônico equivalente nesse conjunto e foram modelados em teste. |
| TRUNCATE, TRIGGER e MAINTAIN efetivos em 11 tabelas para anon/authenticated | Os grants versionados que o aplicativo depende em 0003, 0007, 0008, 0010 e 0012 são de DML. O SQL remove os três privilégios em 11 relações confirmadas e verifica o resultado efetivo nas 12. TRUNCATE e manutenções não são protegidos pela filtragem de linhas das políticas RLS. TRIGGER dá capacidade de criar triggers na relação, sem uso identificado pelos consumidores da aplicação. |
| Defaults do postgres com privilégios de manutenção e REFERENCES, defaults amplos de supabase_admin | Revogação por owner, tipo TABLE, schema public e dois grantees para os defaults de postgres. A migração aborta diante de grant global equivalente direto de postgres aos papéis afetados/PUBLIC. Defaults de supabase_admin exigem confirmar escopo e consumidores antes de mudar uma configuração gerenciada. |
| Nove SECURITY DEFINER, oito com execução PUBLIC | O DDL confirma as funções operacionais, o cliente real de salvar_catalogo_familia e o predicado central is_admin com auth.uid(), perfil admin e ativo. rls_auto_enable carece de confirmação de owner, assinatura, vínculo como event trigger e responsabilidade de manutenção no projeto. |
| authenticator NOINHERIT/NOBYPASSRLS e SET ROLE para anon, authenticated e service_role | A correção preserva memberships e papéis atuais. A política analítica precisará passar pelo isolamento antes de qualquer provisionamento. |
| Data API public/graphql_public, extra path public/extensions, max 5.000, autoexposição desligada e 31/40 rotinas indicadas | Configuração reportada. Conservar schemas, search path, limites, pool, grants customizados e rotas. “0/12” no Dashboard decorre da exibição dos custom grants, conforme evidência fornecida. Evitar Harden Data API e seleção de tabelas no Dashboard. Confirmar GraphQL e REST com as permissões reais em homologação. |
| Nenhum Auth Hook configurado e recurso identificado como Beta | Arquitetura A mantida no código nesta missão. Recomendação para a primeira ativação abaixo. |

## C. ACLs e privilégios padrão

- Relações revistas: catalogo_categorias, catalogo_familias, catalogo_familias_linhas, catalogo_familias_paginas, catalogo_linhas, catalogo_selecoes, conteudo_site, leads, produtos, profiles e vendedor_atividade. A décima segunda, catalogo_familias_produtos, recebe apenas revisão de REFERENCES.
- REFERENCES é necessário para criar FKs e para certas operações DDL, sem participação nos fluxos de DML auditados. Remover grant de tabela para anon/authenticated nos 12 nomes sem alterar constraints instaladas. Se houver REFERENCES efetivo herdado ou por coluna, a proposta aborta e pede revisão do grantor e do papel. No fixture, a revogação preservou a escrita de tabelas com FK e o salvamento de vínculos pela RPC.
- Os roles anon, authenticated, service_role, supabase_auth_admin e supabase_admin têm USAGE explícito em public para preservar Data API, Auth e administração da plataforma. Os demais grants explícitos continuam válidos. Antes de aplicar, identificar roles e consumidores que atualmente dependem **apenas** do USAGE genérico, como jobs ou extensões, e aprovar exceções por papel. Se houver conflito com o isolamento do coletor, parar e resolver a dependência. O SQL usa RESTRICT e lock_timeout de cinco segundos.
- Defaults de postgres preservam DML no escopo existente. Defaults globais somam-se aos de schema. Se houver grant global relevante, inventariar os demais schemas e aprovar correção própria no escopo global. Se os defaults de supabase_admin forem exclusivamente por schema public e os consumidores estiverem comprovados, preparar revisão focal daquele grant. Se globais ou gerenciados, homologar a estratégia com o responsável. Até lá, exigir ACL explícita e verificação pós-migração por objeto novo. Validar owner/role efetivos em criações pelo Dashboard.
- As consultas em analytics/migrations/preflight_operational_acl.sql são somente leitura. Registram owners, grantors, grant options, defaults de role, membresias, ACLs, políticas e vínculos de triggers. Comparar também a lista de rotinas expostas no projeto e revisar as demais rotinas fora das nove confirmadas.

## D. Funções privilegiadas

| Rotina | Consumidor ou dependência | Tratamento |
|---|---|---|
| handle_new_user | Trigger on_auth_user_created em auth.users. Cadastro por Auth cria perfil. | Retirar EXECUTE de PUBLIC. Validar cadastro Auth e criação do perfil. |
| is_active_user | RLS de catalogo_selecoes e validações de usuário ativo. | EXECUTE explícito para anon/authenticated/service_role, preservando caminhos de RLS. |
| is_admin | RLS de perfis, produtos, leads, conteúdo e categorias, triggers, RPC de famílias, leitura analítica e upload. | EXECUTE explícito para anon/authenticated/service_role. Sem identidade retorna false. |
| prevent_catalogo_categoria_cycle / set_catalogo_categoria_auditoria | Triggers de hierarquia e auditoria de categorias em 0012. | Retirar EXECUTE de PUBLIC. Preservar bindings e testar hierarquia e escrita. |
| prevent_self_role_ativo_change | Trigger de perfil em 0010. | Retirar EXECUTE de PUBLIC. Preservar edição legítima e negação de elevação. |
| set_produtos_auditoria | Trigger em 0011. | Retirar EXECUTE de PUBLIC. Preservar carimbo do administrador. |
| salvar_catalogo_familia | FamiliesSection.jsx chama RPC com sessão. SQL exige admin ativo e grants autorizados. | Manter contrato/grants. Testar capa e vínculos com produtos, além de negar papéis indevidos. |
| rls_auto_enable | Origem gerenciada informada. Dependências reais por confirmar. | Deixar ACL como reportada. Confirmar onde é executada e sua governança antes de revogar. |

As revogações alteram execução direta, preservando os triggers já instalados. A recriação de triggers por novos owners exige validar EXECUTE na função. A ordem de resolução de nomes, o uso de pg_temp e a qualificação dos objetos nas funções operacionais podem ser revisados em missão própria. Os resíduos em grants gerenciados, demais rotinas expostas e ausência de FORCE RLS permanecem sob revisão. Aplicar FORCE em lote pode afetar funções SECURITY DEFINER que dependem do owner para escapar da recursão de RLS.

## E. Escolha de autenticação do coletor

| Critério | A · Supabase Auth + hook + PostgREST | B · PostgreSQL direto por Hyperdrive |
|---|---|---|
| Elegibilidade Free | Custom Access Token Hook no Supabase Free, classificado Beta. Worker atual faz requests HTTPS, sem driver novo. | Hyperdrive Free documenta 100.000 statements/dia. Usar conexão direta Supabase, IPv6 no Free. Confirmar rota TLS/IPv6 real e elegibilidade do projeto em ambiente isolado. |
| Isolamento | Collector NOLOGIN, JWT de máquina ≤15 min, allowlist de identidade, schema específico, policy e ACL revalidadas nas RPCs. Sem credencial ampla. | LOGIN exclusivo NOINHERIT/NOBYPASSRLS, sem memberships operacionais, privilégios de CONNECT/USAGE/EXECUTE mínimos, nenhuma tabela, funções de ingestão privadas e identidade baseada em session_user. Proibir associação ao papel postgres e impedir troca de papéis operacionais. |
| Impacto em Auth | Hook roda na emissão de tokens, inclusive no tráfego comercial. Mantém claims de humanos, mas erro/latência no hook pode afetar cadastro, login e renovação. | Caminho do coletor separado da emissão de tokens e sem schema de ingestão exposto em PostgREST. Pressão no pool pode atingir o banco comum. |
| Credenciais, recuperação | Supabase Auth de máquina, senha no cofre, chave publicável para gateway, JWT curto. Pausar, desligar policy, revogar sessão/role e rotacionar senha. Reverter hook aprovado se comprometer login. | Binding com senha exclusiva, TLS verificado, cache de respostas SQL desligado para ingestão. Pausar, retirar LOGIN, revogar EXECUTE, drenar/reiniciar pool, atualizar credencial de forma coordenada e validar a conexão. Revogação precisa alcançar sessões já abertas. |
| Conexões, custo e complexidade | Pool gerenciado do PostgREST. Mais dependência em limites de Auth/Data API e no Beta. Já implementado e testado apenas com SQL e mocks. | Hyperdrive Free documenta teto aproximado de 20 conexões de origem por configuração. Começar no menor limite configurável após confirmar folga no Supabase real. Requer driver, binding, limites de sessão/statement e novo adaptador, com testes de conectividade, perda de sessão e saturação. Dispensar Supavisor como segundo pool no caminho recomendado. |

**Recomendação para a primeira ativação: homologar B em uma prova isolada, mantendo A disponível no código e o cron desligado.** O ganho é retirar a dependência do hook Beta do caminho de emissão de tokens da operação comercial. A adoção exige comprovar conectividade e limite de conexões no plano atual, privilégio mínimo, pool/cache/TLS, rotação e comportamento em falha. Se essa prova falhar sem contratar plano pago, A permanece opção condicionada a teste GoTrue/PostgREST em projeto isolado, regressão de OTP/OAuth/refresh e interrupção da coleta sem derrubar login. Nenhuma arquitetura foi substituída ou ativada nesta entrega.

O adaptador B precisará de aprovação e revisão de SQL. As funções de ingestão atuais dependem de auth.uid() e não devem ser usadas em conexão direta por simulação de claims fornecidas pelo cliente. A proposta B terá entradas explícitas de sessão SQL, grants fechados e nenhuma alteração no leitor administrativo. Validação isolada deve executar as funções como a identidade LOGIN dedicada, sem implicitamente herdar objetos ou roles operacionais e com a credencial ausente do bundle do site.

Fontes oficiais: [Auth Hooks nos planos Supabase](https://supabase.com/docs/guides/auth/auth-hooks), [estágio Beta](https://supabase.com/features/auth-hooks), [conexão Supabase e IP](https://supabase.com/docs/guides/database/connecting-to-postgres), [Cloudflare Hyperdrive com Supabase](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/), [cotas](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [conexões](https://developers.cloudflare.com/hyperdrive/platform/limits/) e [defaults PostgreSQL](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html).

## F. Upload administrativo

functions/api/upload.js valida a sessão no Auth e chama a RPC booleana is_admin usando o mesmo Bearer e SUPABASE_UPLOAD_API_KEY, chave publicável ou anon compatível. Nenhuma credencial ampla é aceita nesse endpoint. A RPC exige admin ativo e recebe um objeto vazio. A autorização ocorre antes de ler o conteúdo. Falhas externas são fechadas com timeout e resposta sanitizada.

O arquivo precisa ser único, até 8 MiB, e passar por verificações estruturais de JPEG, PNG, WebP ou GIF, além de limite de pixels. Arquivos ativos, MIME divergente, cabeçalhos truncados e caminhos arbitrários são recusados. O handler limita o corpo multipart durante a leitura, inclusive sem Content-Length. A resposta continua em { url } e cobre produtos, famílias, banners, Instagram e pasta admin padrão. MIME, extensão e nome no R2 são determinados no servidor. As verificações estruturais não fazem decodificação integral nem recodificação. Confirmar os formatos realmente enviados pelos operadores, a rota Pages, public base HTTPS, binding R2 e política de entrega no domínio público. O endpoint não passa a exigir CAPTCHA, nem altera navegação pública, consentimento, indexação ou rotas comerciais.

## G e I. Ordem e recuperação

1. Conferir o histórico real de migrações e owners. Exportar apenas as ACLs, grant options, grantors, funções e defaults necessários à restauração. Confirmar REST, GraphQL, gatilhos do Auth, grants customizados, workloads e possíveis consumidores do USAGE genérico. Capturar backup verificável e fluxo de rollback. A numeração local é candidata.
2. Ensaiar a mesma configuração em ambiente separado. Conferir acesso legítimo de visitante, cliente, vendedor e administrador, DML/RLS e uploads. Validar gate do coletor antes e depois. Nenhuma alteração via botão Harden Data API.
3. Após autorização, aplicar **hardening operacional como a próxima versão livre**. Na cadeia local 0001–0013, essa seria 0014. A versão analítica existente no diretório de propostas seria promovida como 0015 se ainda não aplicada e se ambas as posições estiverem livres. Se a 0014 já existir remotamente, preservar seu histórico e escolher a próxima sequência de versões livres, reconciliando dependências. Os dois arquivos numerados 0014 no diretório de ensaio não devem ser copiados em lote para a raiz canônica.
4. Validar as negações de ACL/RLS, o perfil criado no cadastro, login, catálogo público, lead PDF, representantes, edição/admin, GraphQL e RPC de famílias. Configurar SUPABASE_UPLOAD_API_KEY apenas no ambiente server-side do Pages, validar endpoint com ativos e inativos e promover a correção de upload sob aprovação. A RPC usa um contrato já existente no banco.
5. Só após homologar a autenticação do coletor, revisar a migração analítica correspondente e aplicá-la com Cron desligado. Se B for escolhida, promover versão analítica ajustada e testada para a identidade SQL, sem expor o ingress. Com A, homologar hook e PostgREST isolados primeiro. Seguir a coleta manual e reconciliação do A2 antes de habilitar agenda.
6. Se houver regressão do banco, pausar o coletor, revogar sua identidade e desligar a policy antes de reintroduzir permissões. Restaurar ACLs e defaults individualmente a partir do baseline com os mesmos grantors e grant options, apenas no delta aplicado. Conferir RLS, permissões e smoke tests após a reversão. Evitar GRANT ALL e não remover histórico analítico. Se a alteração do upload precisar ser interrompida, pausar somente a escrita do upload até corrigir binding/gateway ou retornar a uma versão que mantenha a verificação de admin ativo. Não restaurar a variante que aceita admin inativo.

## H. Evidências e execução local

A suíte de ACL usa PostgreSQL 17.5 via PGlite isolado, aplicando 0001–0013, a RPC de famílias do workspace, cinco tabelas modeladas de famílias/linhas e um event trigger simulado. Reproduz ACLs informadas, inclui defaults gerenciados simulados e testa cadastro por trigger, catálogo e lead público, seleção de cliente, atividade de vendedor, autorização e auditoria administrativas, RPC de famílias e prevenção de ciclos. Confirma abortar e reverter a migração diante de defaults globais conflitantes. A migração analítica falha antes do hardening e passa depois. Os testes do A2 em banco isolado também validam separadamente a ingestão e o acesso administrativo.

Para reproduzir, usar um engine PGlite 17 local, apontar ORI_PG_ENGINE ao dist/index.js e executar node --test analytics/tests/operationalAcl.test.mjs da aplicação. ORI_HISTORY_SOURCE é opcional para apontar ao webapp original quando os testes forem executados em cópia temporária. Os mocks de upload usam Auth, REST e R2 em memória. O build do cliente usa apenas configurações fictícias. Os testes de browser cobrem DIG-02, catálogo/PDF e OAuth/OTP simulados.

Resultado da rodada: **73/73 testes aprovados**, somando regressões DIG-02/DIG-03, upload e o cenário PostgreSQL pré/pós hardening. O fixture SQL independente do DIG-03/A2 também passou no PostgreSQL 17.5. Build Vite de produção aprovado com aviso preexistente de chunk acima de 500 kB. Nenhuma configuração server-side ou canário de teste apareceu no bundle.

## J. Bloqueadores e salvaguardas

- Antes de ativar, comprovar ACLs/defaults/grantors e os consumidores do USAGE genérico, revisar rls_auto_enable e outras rotinas expostas, confirmar schemas além de public e checar os testes de integração com PostgREST/GraphQL/Auth/Pages e R2. A evidência de produção vem do responsável. Testes locais não são validação do projeto remoto.
- Isolamento da alternativa B e compatibilidade do Supabase Free/Hyperdrive precisam de prova separada. Disponibilidade e limites de fornecedores continuam condicionados à homologação prevista no A2.
- Service_role continua com seus grants legados fora do endpoint, conforme migrações anteriores e escopo. O código de upload não usa essa credencial. Sem mudanças de privilégios financeiros, desenho administrativo ou política comercial.
- SEC-02 registra admin operacional, Admin+ estratégico, permissão financeira independente, autenticação reforçada em três etapas, bloqueio ao alternar abas, reautenticação rápida pelo autenticador e recuperação segura. Esses fluxos não foram implementados nesta entrega.

## K. Arquivos da rodada

| Arquivo | Alteração |
|---|---|
| functions/api/upload.js | Autorização, chave pública de gateway, limites e validação de arquivos |
| analytics/migrations/0014_operational_acl_hardening.sql | Candidato SQL de hardening antecedente à migração analítica |
| analytics/migrations/preflight_operational_acl.sql | Consultas somente leitura para inventário e rollback |
| analytics/tests/operationalAcl.test.mjs | PostgreSQL isolado, cenário pré e pós hardening |
| scripts/tests/upload.test.mjs | Sessão, negativas por perfil, formatos, metadata e limites |
| analytics/DIG-03-B1.08.md | Relatório A–K e roteiro de homologação |

Git final: feature/ori-intelligence em c0aa22e. Índice vazio. 16 arquivos rastreados modificados e 52 não rastreados, ante 15 e 47 no preflight. O único arquivo rastreado alterado nesta missão foi functions/api/upload.js, com +191 e −95 linhas no diff. Os cinco arquivos novos constam como não rastreados. git diff --check passou, assim como a checagem de espaços finais dos arquivos da rodada. Nenhuma operação remota, deploy, commit ou push.
