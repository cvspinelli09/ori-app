# ORI Intelligence — DIG-03/A2

## P. Disponibilidade de bots e segurança

| Fornecedor e interface | Conjunto e plano | Disponibilidade e interpretação |
|---|---|---|
| GA4 Data API | runReport, propriedade ORI | Sessões, usuários e eventos instrumentados. GA4 exclui bots conhecidos automaticamente e não informa quantos foram excluídos. Sem métricas de WAF, bot score, autenticidade ou visitas humanas confirmadas. |
| Microsoft Clarity Data Export API | Projeto, exportação agregada | totalBotSessionCount é a medida do detector Clarity nas sessões cobertas. A exportação dá janelas móveis nominais de 24, 48 ou 72 h e limite documentado de 10 chamadas por dia por projeto. O dashboard Bot Activity baseado em logs do CDN é uma fonte separada. Gravações e mapas de calor permanecem no console oficial. |
| Cloudflare GraphQL | httpRequestsAdaptiveGroups, candidato no Free com validação via settings | Requisições HTTP de borda, estimadas quando há amostragem adaptativa. O adaptador coleta volume e recortes por hora, host, caminho público, país, status e cache conforme campos disponíveis. Sem partição por bot, automação ou humanidade neste contrato. |
| Cloudflare GraphQL | firewallEventsAdaptive, candidato no Free com validação via settings | Eventos de segurança retornados e recorte por ação. Disponibilidade por zona, retenção, limite e amostragem devem ser registrados. Ações não estimam ataques totais. O relatório é da zona, e não contém amostra individual no banco. firewallEventsAdaptiveGroups é opção agregada condicionada à elegibilidade Enterprise e está fora do coletor. |
| Cloudflare Console e produtos de bots | Free, Pro, Business e Enterprise | Free oferece Bot Fight Mode na zona elegível. Pro e Business podem usar Super Bot Fight Mode conforme produto e direito. A documentação diferencia visibilidade básica e o Bot Analytics detalhado em Business/Enterprise, com capacidades adicionais via Enterprise Bot Management. Console, campos GraphQL, produto e plano têm matrizes próprias. Nenhuma classe de bot desses produtos está habilitada neste contrato Free. |
| Cloudflare GraphQL | Bot Management, se contratado | Validar Verified Bot, score, campos elegíveis, fronteiras dos grupos e retenção antes de instrumentar. Confirmar no settings e no esquema do projeto. A disponibilidade no console não comprova cobertura da API. |

Fontes oficiais no fim deste relatório. A configuração e as capacidades efetivas da zona ORI ainda precisam de confirmação autorizada.

## Q. Classificação e suspeição

| Classe de tráfego | Evidência mínima | Situação ORI |
|---|---|---|
| humano | Evidência positiva de humano do fornecedor e cobertura conhecida, com o nível de confiança informado | Indisponível nas fontes atuais. Sessões instrumentadas GA4 conservam classe não determinada. |
| automatizado | Detecção explícita de automação pelo fornecedor com unidade e escopo registrados | Sessões de bots detectadas pelo Clarity, agregadas e restritas às superfícies instrumentadas. |
| bot verificado | Sinal explícito de bot verificado do provedor. Em classificação exclusiva, separá-lo de automação sem verificação. | Indisponível nos datasets contratados pelo código. |
| não classificado | O fornecedor não disponibiliza sinal aplicável, suficiente ou confirmado | Volume HTTP Cloudflare, sessões GA4 e eventos de política sem evidência de automação. |

Registre a evidência de segurança em dimensão independente. O contrato inicial distingue unassessed e policy_action. Desafios, bloqueios, logs e permissões podem ser detalhados pela ação observada, com origem e cobertura. Confirmação de incidente depende de evidência correlacionada e triagem autorizada. Eventos de segurança podem afetar tráfego humano, automatizado ou verificado. País é contexto, e o painel não o converte em suspeição.

Compare fontes com suas unidades, janelas, hosts e populações expostos. O total Cloudflare é da zona. A allowlist restringe dimensões que expõem host ou caminho e não redefine o total como tráfego do catálogo. Cloudflare conta requisições de borda. GA4 depende de consentimento, execução do script, navegação elegível e filtros do GA4. Clarity mede sessões das superfícies habilitadas sob consentimento. Diferenças entre fontes não são bot counts. Sessões sem rótulo no Clarity ficam sem classificação mesmo se o contador de bots estiver disponível.

## R. Contratos de consumo e janelas

O módulo posterior usa analytics_read e o reader existente em src/lib/analyticsHistoryReader.js. O contrato declarativo em src/lib/analyticsSecurityContract.js acrescenta evidência, unidade, classificação, sinal de segurança e regra temporal para os quatro indicadores abaixo. Cada leitura preserva fonte, escopo, relatório, janela e fuso originais, dimensões agregadas, versão e cobertura da observação, atualização e estado. O leitor distingue zero medido, fonte sem configuração, sem dados, cobertura parcial, atraso, indisponibilidade, falha e acesso negado. Nenhum bloco expõe registros individuais, URLs com parâmetros, IPs ou identificadores de autenticação.

| Indicador | Unidade | Regra |
|---|---|---|
| edge_requests | requisições | Somar apenas janelas fechadas, disjuntas e comparáveis. Exibir cobertura e amostragem. |
| edge_policy_events | eventos retornados | Mostrar por janela, com ação e limite do fornecedor. Preservar indicação de amostragem e truncamento. |
| clarity_detected_bot_sessions | sessões detectadas | Mostrar observações em suas próprias janelas móveis. Períodos de painel selecionam a série, sem somar as observações. |
| ga4_sessions | sessões instrumentadas | Manter recortes originais. Agregar somente série diária completa e disjunta da mesma propriedade e escopo. Validar o total com relatório do mesmo período antes de apresentá-lo como equivalente ao console. |

| Período de painel | Janela civil fechada | Suporte e limitações |
|---|---|---|
| Últimos 7, 30 ou 90 dias | Hoje exclusivo, retrocedendo o número escolhido | Cloudflare e série diária GA4 dependem da cobertura armazenada. Contagens de eventos e views também exigem recortes completos e comparáveis. Usuários únicos GA4 exigem consulta exata da janela. |
| Mês corrente | Primeiro dia do mês até hoje exclusivo | No primeiro dia, informar que não há dias completos. Usuários únicos exigem consulta exata. |
| Último mês completo | Primeiro dia do mês anterior até primeiro dia do atual, exclusivo | GA4 monthly já consulta o total mensal diretamente. Disponibilidade das demais métricas segue o histórico efetivamente coletado. |
| Personalizado | Início inclusivo e fim exclusivo, máximo 1.095 dias, limitado a dias passados | Não converte retenção do fornecedor em cobertura disponível. Requer relatório exato GA4 para métricas não aditivas. |

Use datas civis na zona da propriedade para GA4, UTC para os dias Cloudflare e instantes reais para Clarity. Atividade do dia em curso pode ser uma consulta separada futura, marcada parcial. Não some usuários ativos, totais ou novos de dias ou dimensões distintas como usuários únicos do intervalo. Calcule taxa de engajamento apenas com sessões engajadas e sessões elegíveis, alinhadas e completas, ou use a taxa do relatório exato. Preserve o denominador para médias. Dimensões truncadas ou sujeitas a limiar ficam parciais. Para Clarity, 7/30/90 dias permitem tendência de observações e cobertura, sem um total exato de bots ou de sessões. Janelas sobrepostas de 24/48/72 h permanecem separadas. A média de rolagem carece de denominadores válidos por janela para consolidação.

## S. Riscos e vulnerabilidades

| Prioridade | Evidência local | Impacto | Tratamento |
|---|---|---|---|
| P0 · pressuposto de autenticação do A | analytics/worker/storage.js:5–44 e analytics/migrations/0014_analytics_history.sql:11–77 | Credencial ampla comprometeria dados operacionais. Uma chave publicável isolada fornece acesso de gateway, sem conferir o papel coletor. | Corrigido localmente com emissão GoTrue para uma identidade dedicada, bloqueio por padrão, credencial curta e isolamento por schema. Validar no projeto antes de ativar. |
| P0 · ACL herdada de PUBLIC | analytics/migrations/0014_analytics_history.sql:11–29 | Acesso ao schema operacional poderia ser herdado por papel novo mesmo com NOINHERIT. Uma alteração de ACL após a emissão poderia abrir outros caminhos durante o JWT ativo. | Migration, hook e RPCs conferem isolamento. Auditar privilégios padrão e monitorar drift. Manter a coleta parada até homologar as permissões. |
| P1 · integridade das observações | analytics/migrations/0014_analytics_history.sql, valid_payload e analytics_finish | Uma identidade de máquina comprometida ainda pode fornecer falsos agregados dentro de seus relatórios, limites e escopos permitidos. | Conferir variações anômalas e cobertura com os consoles, restringir cofre e função de rotação, pausar e invalidar identidade se necessário. |
| P0 · autorização preexistente de upload | functions/api/upload.js:18–53,90–126 | A validação local lê role sem checar ativo. Se uma sessão continuar válida após inativação, o endpoint pode manter privilégio de upload. Também consulta perfil com credencial ampla. | Correção separada. Aplicar condição ativa e autoridade única, substituir acesso amplo, revisar validação de bytes, tipos, nomes e política pública do bucket. |
| P1 · formulário preexistente | functions/api/contact.js:1–64 | Endpoint público dispara mensagens, e a função registra respostas de erro do provedor. O handler não demonstra limitação efetiva de abuso ou sanitização de logs. Eventuais controles na borda ainda precisam de evidência. | Em tarefa separada, verificar limites e proteção na borda, adicionar limites e validações no servidor, remover payloads de logs e testar a entrega legítima. |
| P1 · leads preexistentes | supabase/migrations/0001_init.sql:142–143 e grants posteriores | Inserção pública na base versionada precisa de análise de integridade, volume e limites do sistema. A política efetiva remota não foi inferida. | Diagnóstico separado dos contratos de leads. Confirmar regras em vigor e proteger a via de ingestão autorizada sem quebrar o catálogo. |
| P1 · superfície de borda e terceiros | analytics/wrangler.toml, functions/api, cabeçalhos e configuração remota fora da auditoria local | Entitlements, HTTPS, origem, controles de abuso, CSP e ausência de rotas públicas do Worker podem divergir da configuração versionada. | Homologar a configuração real e documentar exceções antes da publicação, com regras de coleta/privacidade por superfície. |

## T. Hardening e critérios de homologação

| Prioridade | Controle | Evidência de aceite |
|---|---|---|
| P0 · banco | Isolation gate em todos os caminhos de ingestão, exposição PostgREST limitada e RLS default-deny em schema privado | Banco descartável mais teste autorizado de ponta a ponta. Coletor consegue executar só as quatro RPCs previstas e não lê perfis, leads, tabelas operacionais, histórico privado ou schema financeiro sentinela. Anônimo, cliente, vendedor e admin inativo recebem negação no reader. |
| P0 · segredo e identidade | GoTrue padrão com senha de máquina aleatória sob custódia, JWT ≤15 min, tokens de fornecedor somente leitura em escopo mínimo, rotação e interrupção | Credencial de gateway isolada falha. Usuário normal não recebe papel coletor. Expirado, sujeito incorreto, issuer divergente, refresh e payload malformado são rejeitados nos testes aplicáveis. Cofre, acesso e rotação revisados. |
| P0 · exposição e privacidade | Worker exclusivamente programado, sem workers.dev, previews ou rota HTTP pública. Expor apenas schema ingress e RPC administrativa prevista. Manter DIG-02 e as projeções de dados aprovadas | Provas de roteamento, de exclusão entre superfícies, de ausência de segredo no bundle e de ausência de dimensões livres e identificadores pessoais nas leituras. |
| P0 · fronteira Cloudflare e aplicação | Rever WAF e rate limiting elegíveis, TLS/hosts, origem quando houver, identidade admin ativa em escrita privilegiada e resposta a abuso | Evidência de execução legítima e de bloqueio de acessos indevidos. Avaliar CSP e demais cabeçalhos com mocks de autenticação, catálogo e fornecedores antes de aplicar. Corrigir upload em missão própria. |
| P1 · governança | Alertas de drift ACL, atraso, série parcial, picos, orçamento, erro de provedor e validade de token | Alertas apresentam estado e metadados delimitados. Simular pausa, revogação e recuperação sem duplicar snapshots. Restringir acesso financeiro futuro por permissão independente. |

## Auditoria da 0014 e identidade do Worker

| Controle | Implementação local |
|---|---|
| Schemas e grants | ori_analytics é privado e usa RLS default-deny. ori_analytics_ingest contém apenas claim, finish, clarity_reserve e prune. O autenticator pode assumir o papel coletor após validação do JWT no PostgREST. O papel é NOLOGIN, NOINHERIT e NOBYPASSRLS, com execução explícita e sem direitos sobre tabelas. O isolamento exige negar USAGE/CREATE efetivo em schemas não sistêmicos fora do ingress. Não alterar os grants globais nesta entrega. |
| SECURITY DEFINER | Funções fixam search_path e referenciam objetos qualificados. Grants a PUBLIC são retirados explicitamente dos pontos novos. Só supabase_auth_admin pode executar o hook. O executor administrativo usa auth.uid() e public.is_admin() da 0010, que exige o perfil admin ativo. O reader concede execução de authenticated, e a função decide o acesso a cada chamada. |
| Argumentos | Relatórios/escopos conhecidos, datas finitas, limites de 30 janelas por página, deslocamento limitado, intervalo máximo de 1.095 dias, payload limitado e dimensões/métricas permitidas. A consulta SQL é estática, sem identificadores arbitrários. Sem acesso por troca de parâmetros a tabelas ou perfis. |
| Concorrência | Reserva por fonte e escopo, unicidade por slot, expiração e rejeição de encerramento tardio. Upsert atômico preserva melhor snapshot na mesma identidade. Reserva de Clarity é serializada por projeto, e o teto local é dez tentativas na janela móvel de 24 h. |
| Retenção | Aprovada pelo proprietário na policy, comparada à configuração do Worker, de 30 a 1.095 dias. A rotina prune rejeita override do coletor. A coleta Cloudflare dispara manutenção quando configurada. Backup, exclusão e prazos definitivos requerem decisão ORI. |
| Compatibilidade | Proposta permanece em webapp/analytics/migrations. Antes da aplicação, confirmar sequência canônica 0001–0013, ausência de colisão 0014, owner, grants reais e a definição de is_admin. A migração roda em transação e falha fechada diante de ACL incompatível. |
| Reversão | Desligar o Cron e a policy. Revogar papel no authenticator e execução do coletor se houver incidente. Remover o ingress da exposição PostgREST, desativar ou restaurar a configuração anterior do hook e revogar sessões/credencial da máquina. Preservar histórico e backup. Remover objetos 0014 explicitamente em ordem reversa só com aprovação de retenção e verificação de dependências. Restaurar ACLs apenas se ajustadas na ativação e com inventário anterior. |

A identidade nasce em uma conta exclusiva do Supabase Auth, criada pelo responsável, sem permissões de catálogo nem perfil administrativo. O responsável registra o UUID na policy privada e configura o Custom Access Token Hook. Em grant por senha, o hook valida o UUID e o sub, a função atual authenticated, a policy e o isolamento. GoTrue emite o JWT assinado com role ori_analytics_collector, sub da máquina e expiração de até 15 minutos. O Worker valida formato, papel, sub, issuer, audience e expiração antes de chamar o PostgREST. A gateway usa a chave publicável, o PostgREST verifica assinatura e assume o papel, e as RPCs conferem o sub e o isolamento de novo. O Worker descarta o refresh token. O hook devolve as claims originais para outros usuários. Sem conta configurada, com policy desligada ou ACL incompatível, a identidade não é habilitada.

Provisionar SUPABASE_URL, SUPABASE_COLLECTOR_API_KEY, SUPABASE_COLLECTOR_SUBJECT, e-mail exclusivo SUPABASE_COLLECTOR_EMAIL e senha SUPABASE_COLLECTOR_PASSWORD. Restringir a configuração da senha e do e-mail ao cofre do Worker. Rotacionar senha por pausa, revogação das sessões, atualização sincronizada no Auth/cofre e coleta supervisionada antes de reativar. Se substituir a conta, trocar o UUID cadastrado após revogar o anterior. A implantação requer confirmação de versão e formato do JWT, role switching, hook prévio, regras de senha, CAPTCHA/limites do Auth e política de criação de perfil associada à conta. A integração GoTrue + gateway + PostgREST real permanece bloqueada nesta missão.

| Alternativa se o caminho dedicado não for homologado | Segurança e complexidade |
|---|---|
| Papel LOGIN via transporte PostgreSQL/Hyperdrive, com função de ingestão restrita | Evita chave de assinatura e bypass RLS. Exige revisar ACLs, modelo de identidade no banco, pool, rotação e configuração Cloudflare. Complexidade média a alta. |
| Broker dedicado com emissor confiado ao PostgREST | Pode emitir só tokens curtos do coletor. Cria nova fronteira e risco material de emissão de tokens privilegiados se a chave for ampla. Exige nova aprovação e revisão de custódia. Complexidade alta. |
| service_role, sb_secret_ ou chave de assinatura ampla | Alcance incompatível com o princípio de privilégio mínimo desta missão. Essas rotas de autenticação permanecem fora da implementação. |

## Histórico inicial Cloudflare

1. Na etapa de leitura autorizada, consultar settings e campos compatíveis por dataset e zona. Registrar maxDuration, notOlderThan, maxPageSize, acesso, amostragem e a primeira data realmente coberta. Registrar diferenças entre o HTTP adaptativo e eventos de segurança.
2. Planejar do último dia UTC fechado para trás até o primeiro dia completo dentro da retenção de cada dataset. Coletar uma janela UTC disjunta por dia e checkpoint de fonte/relatório/data. Preservar janela, dimensão, sampleInterval quando retornado, quantidade e limite de linhas.
3. Planejar job supervisionado dedicado e limitado, sem expor endpoint HTTP nem reutilizar slots históricos como horário do job. O coletor recorrente já revisita 1–3 dias recentes conforme configuração. A execução retroativa mais longa ainda requer rotina própria. Limitar paralelismo por fonte, reservar cotas e pausar entre lotes se os limites forem alcançados.
4. Reprocessar as mesmas janelas por identidade estável. Respostas truncadas, indisponíveis ou com cobertura inferior preservam resultado válido anterior. Para dimensões limitadas, reduzir a janela quando a metodologia permitir e deduplicar recortes. Sinalizar dados amostrados separadamente de truncamento. Datas fora da retenção, sem licença, sem coleta ou com falha aparecem como lacuna, com causa conhecida quando disponível. Ausência de observação fica sem valor. Dias completos com zero medido podem ser registrados como zero.
5. Na reconciliação, comparar requests com requests, mesmo UTC, hosts, filtros e população. Comparar ações de segurança ao recorte equivalente. A diferença de volume para o GA4 e a geografia ficam como contexto, sem atribuição de automação ou ataque.

## Ordem de ativação após homologação

1. **Validação remota somente de leitura.** Confirmar owner, migrações, pg_namespace, pg_roles, pg_auth_members, pg_default_acl e grants efetivos por schema/relação/coluna/função. Conferir PUBLIC com acldefault e aclexplode, além da exposição real no Dashboard do Data API. Conferir Auth Hook, conta máquina e regras do Auth, zona/propriedade/projeto, capacidades e cotas. Usar papéis autorizados e resultados sanitizados.
2. **Homologação de schema e permissões.** Se PUBLIC der acesso operacional ou houver heranças, preparar mudança separada de ACL com inventário e teste de usuários operacionais. Se a alteração conflitar com o aplicativo, parar e homologar outro mecanismo. Aprovar retenção, hosts, escopos e acesso financeiro independente. Fazer backup e ensaiar restauração.
3. **Aplicação autorizada da migração.** Conferir numeração, promover o SQL ao diretório canônico da raiz Git e aplicar como owner. Conferir RLS, funções e grants. Adicionar apenas ori_analytics_ingest aos schemas expostos para ingestão e manter ori_analytics privado. Testar negações de acesso e plano de reversão.
4. **Criação do Worker.** Usar analytics/wrangler.toml, configurar sem triggers no primeiro deploy e manter ANALYTICS_COLLECTION_ENABLED=false, sem rota HTTP, previews ou workers.dev.
5. **Configuração de variáveis públicas e secrets.** Conferir nomes no wrangler.toml e o fuso GA4. Provisionar conta máquina, policy, hook e cinco configurações Supabase acima. Injetar no Worker GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY, CLARITY_EXPORT_API_TOKEN e CLOUDFLARE_ANALYTICS_API_TOKEN no cofre. Planejar a rotação do token Cloudflare antes de 04/03/2027. Worker e policy devem concordar em retenção, escopos e hosts. Habilitar a policy apenas para teste controlado. Segredos ficam fora de variáveis VITE, logs, terminal e repositório.
6. **Primeira coleta manual supervisionada.** Executar runCollection uma fonte por vez, com slot atual em runtime privado de administração, secrets do cofre e Cron desligado. Confirmar papel observado no PostgREST, negações, orçamento e snapshots. A função exportada é ponto de entrada interno, sem rota pública.
7. **Reconciliação com consoles oficiais.** Comparar unidades, recortes, fuso, amostragem, revisão GA4, recortes Clarity e limitações Cloudflare. Registrar sinais de cobertura e aprovar as diferenças. A aprovação DIG-02 da coleta e da política de privacidade continua uma condição separada de publicação.
8. **Ativação controlada do Cron.** Após aceite explícito, cadastrar expressões UTC versionadas e habilitar ANALYTICS_COLLECTION_ENABLED, observando os primeiros disparos e alertas. Controlar as chamadas Clarity que partem de outras ferramentas pelo mesmo projeto.
9. **Interrupção e recuperação.** Desligar variável e triggers, suspender policy, revogar sessão/papel conforme incidente e preservar histórico. Corrigir dependência, confirmar permissões/hook e reprocessar apenas janelas elegíveis com o mesmo identificador. Reconciliar antes de retomar.

## Evidências locais e Git

- 46/46 testes Node e Chromium com mocks. Cobrem início de sessão, papel dedicado, rejeição de credenciais amplas e tokens incompatíveis, períodos civis, proteção de rotas, consentimento, catálogo e PDF.
- PostgreSQL 17.5 isolado, com a migração aplicada em um fixture. Testes conferiram ACLs, vínculo das claims, acesso do coletor, leitura administrativa, negação para anônimos, cliente, vendedor e admin inativo, argumentos inválidos, serialização, preservação do histórico e teto de dez chamadas Clarity. Uma segunda aplicação simulou USAGE de PUBLIC no schema operacional e confirmou aborto integral da migração, sem criar papel ou schema e preservando o acesso original do anônimo.
- Build Vite executado em cópia local com variáveis fictícias. A varredura do bundle não encontrou os marcadores server-side dos segredos dos fornecedores ou da conta de máquina. O Vite sinalizou um chunk principal acima de 500 kB.
- Branch feature/ori-intelligence, HEAD c0aa22e e índice vazio. Preflight com 15 modificados e 45 não rastreados. Resultado com 15 modificados e 47 não rastreados. git diff --check passou e foi complementado por verificação de espaços ao fim de linha nos sete arquivos da A2. O Git do ambiente emitiu avisos de normalização LF/CRLF e de acesso ao ignore global.
- Arquivos preexistentes do DIG-03/A editados: analytics/README.md, analytics/migrations/0014_analytics_history.sql, analytics/tests/storage.sql, analytics/worker/storage.js e scripts/tests/analyticsHistory.test.mjs. Novos no A2: analytics/DIG-03-A2.md e src/lib/analyticsSecurityContract.js. Todos estão não rastreados desde suas respectivas missões. O diff convencional dos arquivos rastreados continua refletindo as alterações anteriores.
- O fixture SQL valida papéis e permissões por SET ROLE, sem tráfego HTTP real. A configuração e os dados dos fornecedores, a autenticação remota e a política de acesso do Supabase de produção ainda precisam de homologação.

## Referências oficiais

- [GA4 e exclusão automática de tráfego de bots](https://support.google.com/analytics/answer/9888366)
- [Clarity Data Export API](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-data-export-api)
- [Cloudflare GraphQL Settings](https://developers.cloudflare.com/analytics/graphql-api/features/discovery/settings/)
- [Cloudflare WAF e Security Events](https://developers.cloudflare.com/waf/analytics/security-events/)
- [Cloudflare Bot Analytics](https://developers.cloudflare.com/bots/bot-analytics/)
- [Cloudflare Bot Fight Mode](https://developers.cloudflare.com/bots/get-started/free/)
- [Supabase Custom Access Token Hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook)
- [Supabase API Keys](https://supabase.com/docs/guides/api/api-keys)
- [PostgREST e exposição de schemas](https://docs.postgrest.org/en/stable/references/api/schemas.html)
