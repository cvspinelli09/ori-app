# ORI Intelligence · DIG-03/A

O Worker é independente do Cloudflare Pages e parte desabilitado. Cada agendamento coleta uma fonte. A aplicação pode consumir as séries com seu cliente Supabase e a sessão já existente. A leitura exige administrador ativo no banco.

## Agendamento e histórico

| Fonte | UTC | Janela e revisão |
|---|---|---|
| Clarity | 04:05 | Três chamadas sequenciais no máximo por rodada. Total, dispositivo e URL. Cada chamada conserva sua própria janela móvel, de 24 horas por padrão, ancorada na hora da requisição. Uma janela maior continua sendo um agregado único. |
| Cloudflare | 05:35 | Dois dias UTC encerrados por padrão, conforme retenção e duração permitidas no dataset. Consulta as capacidades da zona a cada rodada. |
| GA4 | 08:20 | Até três dias encerrados na zona de tempo da propriedade e o último mês civil completo consultado diretamente. |

Se mudar a agenda, ajuste juntos `triggers.crons` e a variável `*_CRON_UTC` correspondente. Triggers coincidentes não despacham. O Worker reserva o orçamento por projeto Clarity em banco antes de cada chamada. O limite local é de dez chamadas nas últimas 24 horas. Chamadas feitas fora deste coletor também consomem a cota do fornecedor. Uma recusa de cota ou acesso interrompe os demais pedidos do Clarity na rodada.

## Matriz de relatórios

| Fonte e relatório | Dimensões | Métricas e unidade | Agregação |
|---|---|---|---|
| GA4 `daily`, `monthly` | Total da propriedade | Usuários ativos, totais e novos em usuários. Sessões e sessões engajadas em sessões. Taxa de engajamento em fração de 0 a 1. Visualizações em views. Engajamento em segundos. | Usuários e taxa vêm do fornecedor para a janela consultada. Somar usuários diários não produz os usuários do mês. |
| GA4 `countries`, `devices`, `channels` | Código de país, categoria do dispositivo, ou canal padrão da sessão | País e dispositivo com sessões e usuários ativos. Canal com sessões e sessões engajadas. | Usar o recorte original. Usuários podem aparecer em múltiplas dimensões. |
| GA4 `pages`, `catalog_events` | Caminho permitido ou evento previsto no contrato DIG-02 | Visualizações ou contagem de eventos. | Avaliar cobertura da consulta. Os eventos são delimitados pelo contrato, sem dimensões personalizadas de usuário. |
| Clarity `overview`, `devices`, `pages` | Total, dispositivo ou caminho de um host aprovado | Sessões totais e de bots. Profundidade média de rolagem em percentual de 0 a 100. Subtotais de cliques frustrados, cliques sem resposta, retornos rápidos e erros de script. | Manter o agregado do fornecedor. Janelas móveis de consultas distintas podem sobrepor. Subtotais de fricção não são taxas ou totais de sessões. |
| Cloudflare `requests`, `hourly`, `hosts`, `paths`, `countries`, `status`, `cache` | Total, hora UTC, host, caminho, país, status HTTP ou estado de cache | Requisições HTTP estimadas no dataset adaptativo. | Unicamente janelas disjuntas de cobertura compatível. Requisições de borda, visualizações e visitantes têm unidades distintas. |
| Cloudflare `security` | Ação de segurança | Número de eventos retornados no recorte e agrupados em memória. | Série de eventos observados, sujeita a disponibilidades e limite. O agregado de segurança indisponível no Free fica fora da seleção. |

As consultas GA4 usam verificação de compatibilidade, paginação limitada, cotas e indicadores de limiar, amostragem e perda de linhas. O Clarity oferece relatórios agregados e o reader pode montar um link para o painel oficial, onde os mapas de calor e as gravações são consultados. A documentação oficial do Clarity determina janela, dimensões e cotas. Os nomes de campos de fricção vêm de amostras observadas e a homologação deve confirmar os valores não nulos do projeto ORI. Campos ausentes ficam sem observação. As consultas Cloudflare registram o limite atingido, os campos disponíveis, a natureza adaptativa e o intervalo de amostra quando retornado.

[GA4 Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema) · [Clarity Data Export API](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-data-export-api) · [Referência observacional de campos do Clarity](https://frictionscope.dev/docs/clarity-data-export-api) · [Cloudflare Settings node](https://developers.cloudflare.com/analytics/graphql-api/features/discovery/settings/)

## Persistência e contrato de leitura

A proposta `migrations/0014_analytics_history.sql` sucede as migrações canônicas 0001–0013 e usa `public.is_admin()` da 0010. A tabela de execuções bloqueia um segundo coletor concorrente por fonte e escopo. A identidade de execução inclui o horário agendado. O vencimento da reserva invalida uma gravação tardia. O histórico identifica a observação pelo conjunto de fonte, escopo, relatório, início, fim, tipo de janela e fuso. A gravação do snapshot e o encerramento são atômicos. Uma resposta de qualidade inferior para a mesma observação conserva a versão mais completa. Cada tentativa conserva seu estado e cobertura. A retenção padrão de 400 dias é ajustável.

O JSONB armazena somente linhas agregadas de um relatório. Dimensões livres, termos de pesquisa, IPs, identificadores pessoais e parâmetros de URL ficam fora da projeção. A SQL limita acesso ao schema privado e a quatro RPCs de ingestão/manutenção somente para o papel coletor em ori_analytics_ingest. A RPC de leitura exige a sessão Supabase e um perfil admin ativo.

Use `readAnalyticsHistory(client, { source, scope, report, from, to, limit, offset })` e `readAnalyticsMetric(history, metric)`. Passe limites em ISO 8601 representando o intervalo que deve conter as janelas solicitadas. A leitura expõe o melhor snapshot persistido, a última tentativa pertinente, o último agendamento da fonte e o estado de atraso. A página contém até 30 snapshots. O reader entrega unidade, regra de agregação, dimensões, período, atualização e cobertura. Estados incluem `measured_zero`, `not_configured`, `no_data`, `partial`, `late`, `unavailable`, `integration_error` e `access_denied`. Antes da primeira execução, o banco só consegue constatar ausência de histórico. O atraso tem limiar de 36 horas em consultas recentes de uma fonte já executada.

## Ativação real após homologação

O procedimento em nove etapas, a revisão de segurança e o contrato de autenticação estão no [DIG-03/A2](DIG-03-A2.md). A coleta permanece desligada por padrão. O acesso usa a conta de máquina Supabase Auth com hook restrito e chave publicável de gateway.

## Testes locais

```powershell
node --test scripts/tests/analyticsHistory.test.mjs scripts/tests/analytics.test.mjs scripts/tests/catalogoGeneration.test.mjs
npm run build
```

O teste de SQL destina-se a um banco local vazio. Pode ser executado com `psql -f analytics/tests/storage.sql` em uma conexão local previamente selecionada. Os testes JavaScript injetam respostas offline e geram uma chave temporária em memória para a assinatura Google.
