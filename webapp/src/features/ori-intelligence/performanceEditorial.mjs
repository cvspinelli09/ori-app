const fmt = n =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR', {
        maximumFractionDigits: 0
      })
    : '—';

const pct = (n, digits = 1) =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }) + '%'
    : '—';

const valid = n =>
  Number.isFinite(n) && n >= 0;

const ratio = (a, b) =>
  valid(a) && valid(b) && b > 0 && a <= b
    ? a / b * 100
    : null;

const average = (a, b) =>
  valid(a) && valid(b) && b > 0
    ? a / b
    : null;

const dateLabel = value =>
  value
    ? value.slice(0, 10).split('-').reverse().join('/')
    : '—';

export const PERFORMANCE_EDITORIAL_SOURCE =
  'ORI · Monitoramento de infraestrutura';

export function buildPerformanceEditorial(performance) {
  const current = performance?.current;

  if (!current) return null;

  const v = current.values ?? {};
  const c = current.coverage ?? {};
  const d = current.distributions ?? {};

  const expected = current.expectedDays ?? 0;
  const observed = current.observedDays ?? 0;

  const requestDays = c.requests?.observed ?? 0;
  const httpDays = c.httpTotal?.observed ?? 0;
  const cacheDays = c.cacheTotal?.observed ?? 0;
  const securityDays = c.blocks?.observed ?? 0;

  const coverageText = days =>
    `${fmt(days)} de ${fmt(expected)} dias selecionados`;

  const requestAverage =
    average(v.requests, requestDays);

  const blockAverage =
    average(v.blocks, securityDays);

  const successRate =
    ratio(v.http2xx, v.httpTotal);

  const redirectRate =
    ratio(v.http3xx, v.httpTotal);

  const clientErrorRate =
    ratio(v.http4xx, v.httpTotal);

  const statusRows = d.httpCodes ?? [];
  const cacheRows = d.cacheStatuses ?? [];
  const hosts = d.hosts ?? [];
  const hours = d.hours ?? [];

  const serverErrors = statusRows
    .filter(row => /^5\d{2}$/.test(row.name))
    .filter(row => valid(row.value))
    .sort((a, b) => b.value - a.value);

  const mainError = serverErrors[0];

  const mainCache = cacheRows
    .filter(row => valid(row.value))
    .slice()
    .sort((a, b) => b.value - a.value)[0];

  const cacheLabels = {
    dynamic: 'Dinâmico',
    none: 'Sem classificação',
    revalidated: 'Revalidado',
    miss: 'MISS',
    expired: 'Expirado',
    hit: 'HIT'
  };

  const leaderHost = hosts
    .filter(row => valid(row.value))
    .slice()
    .sort((a, b) => b.value - a.value)[0];

  const hourlyRows = hours.filter(
    row => valid(row.value) &&
      Number.isInteger(row.observedDays) &&
      row.observedDays > 0
  );

  const hourlyComparable =
    hourlyRows.length === 24 &&
    hourlyRows.every(
      row =>
        row.observedDays === hourlyRows[0].observedDays
    );

  const peakHour = hourlyComparable
    ? hourlyRows
        .slice()
        .sort((a, b) => b.value - a.value)[0]
    : null;

  const hourLabel = hour =>
    String(hour).padStart(2, '0') + 'h';

  const dailyRows = (current.series ?? [])
    .filter(row => valid(row.requests));

  const peakDay = dailyRows
    .slice()
    .sort((a, b) => b.requests - a.requests)[0];

  const catalogHost = hosts.find(
    row => row.name === 'catalogo.ori.com.br'
  );

  const difference =
    valid(v.requests) && valid(v.httpTotal)
      ? v.httpTotal - v.requests
      : null;

  const differenceRate =
    Number.isFinite(difference) && v.requests > 0
      ? Math.abs(difference) / v.requests * 100
      : null;

  const readings = [

    /* 01 — DEMANDA DIGITAL */

    {
      id: 'demand',
      title: 'Demanda digital',

      headline: valid(v.requests)
        ? `${fmt(v.requests)} requisições observadas`
        : 'Demanda ainda não mensurável',

      body: valid(v.requests)
        ? `A infraestrutura monitorada registrou ${fmt(v.requests)} requisições, com média de ${fmt(requestAverage)} por dia observado. ${
            peakDay
              ? `O maior volume diário ocorreu em ${dateLabel(peakDay.date)}, com ${fmt(peakDay.requests)} requisições.`
              : ''
          }`
        : 'Não existem registros válidos de requisições para o período selecionado.',

      insight: valid(v.requests)
        ? 'O acompanhamento da demanda permite identificar oscilações de tráfego e orientar o dimensionamento da infraestrutura digital.'
        : 'Aguardar a formação de uma base histórica válida.',

      limitation:
        `Cobertura de ${coverageText(requestDays)}. Requisições HTTP não equivalem a visitantes, sessões ou acessos exclusivos ao catálogo. Os volumes são estimativas provenientes de amostragem adaptativa.`
    },

    /* 02 — ESTABILIDADE TÉCNICA */

    {
      id: 'stability',
      title: 'Estabilidade técnica',

      headline: valid(v.errorRate)
        ? `${pct(v.errorRate)} de respostas 5xx`
        : 'Estabilidade ainda não mensurável',

      body: valid(v.httpTotal)
        ? `Das ${fmt(v.httpTotal)} respostas HTTP classificadas, ${pct(successRate)} pertencem à classe 2xx, ${pct(redirectRate)} à classe 3xx, ${pct(clientErrorRate)} à classe 4xx e ${pct(v.errorRate)} à classe 5xx. ${
            mainError
              ? `O código ${mainError.name} foi o mais frequente entre os erros 5xx, com ${fmt(mainError.value)} ocorrências estimadas.`
              : ''
          }`
        : 'Não existem registros HTTP válidos para esta análise.',

      insight: valid(v.http5xx)
        ? v.http5xx > 0
          ? 'Investigar a origem, a recorrência e a distribuição temporal dos erros 5xx, correlacionando os registros com os serviços de origem.'
          : 'Manter o acompanhamento preventivo dos códigos de resposta.'
        : 'Aguardar registros válidos de respostas HTTP.',

      limitation:
        `Cobertura de ${coverageText(httpDays)}. A taxa utiliza o total do próprio relatório HTTP. Respostas 5xx não constituem uma medição direta de indisponibilidade, uptime ou impacto sobre usuários.`
    },

    /* 03 — EFICIÊNCIA OPERACIONAL */

    {
      id: 'efficiency',
      title: 'Eficiência operacional',

      headline: valid(v.cacheHitRate)
        ? `${pct(v.cacheHitRate, 2)} de cache HIT`
        : 'Eficiência de cache ainda não mensurável',

      body: valid(v.cacheTotal)
        ? `Foram identificadas ${fmt(v.cacheHits)} requisições classificadas como HIT entre ${fmt(v.cacheTotal)} registros de cache. ${
            mainCache
              ? `A classificação predominante foi ${cacheLabels[mainCache.name] ?? mainCache.name}, com ${fmt(mainCache.value)} registros.`
              : ''
          }`
        : 'Não existem registros válidos de classificação de cache.',

      insight:
        'Avaliar a elegibilidade dos recursos para armazenamento em cache, diferenciando conteúdo estático, dinâmico, autenticado e personalizado antes de recomendar mudanças nas políticas de distribuição.',

      limitation:
        `Cobertura de ${coverageText(cacheDays)}. Uma baixa taxa de HIT não demonstra, isoladamente, ineficiência. Não estão disponíveis medições de economia de banda, latência ou custos evitados.`
    },

    /* 04 — PROTEÇÃO DIGITAL */

    {
      id: 'protection',
      title: 'Proteção digital',

      headline: valid(v.blocks)
        ? `${fmt(v.blocks)} bloqueios observados`
        : 'Proteção ainda não mensurável',

      body: valid(v.blocks)
        ? `Os registros de segurança apresentam ${fmt(v.blocks)} ações de bloqueio, equivalentes a uma média de ${fmt(blockAverage)} por dia com dados válidos.`
        : 'Não existem registros válidos de segurança para o período.',

      insight:
        'Acompanhar a recorrência dos bloqueios e avaliar a efetividade das regras de proteção, investigando padrões anormais e possíveis falsos positivos.',

      limitation:
        `Cobertura de ${coverageText(securityDays)}. Os registros representam eventos observados, não necessariamente ataques confirmados, usuários distintos ou a totalidade das ações de segurança. Dias sem registros válidos não são tratados como zero.`
    },

    /* 05 — DISTRIBUIÇÃO DA INFRAESTRUTURA */

    {
      id: 'distribution',
      title: 'Distribuição da infraestrutura',

      headline: leaderHost
        ? `${leaderHost.name} lidera os registros`
        : 'Distribuição por host indisponível',

      body: leaderHost
        ? `Entre os hosts observados, ${leaderHost.name} apresentou o maior volume, com ${fmt(leaderHost.value)} requisições. ${
            catalogHost
              ? `O endereço catalogo.ori.com.br registrou ${fmt(catalogHost.value)} requisições.`
              : ''
          }`
        : 'Não existem registros válidos para a distribuição por host.',

      insight:
        'A segmentação por host auxilia na identificação dos serviços com maior demanda e na priorização de futuras investigações técnicas.',

      limitation:
        `Cobertura de ${coverageText(current.distributionCoverage?.hosts?.observed ?? 0)}. ${
          current.distributionCoverage?.hosts?.partial
            ? 'A distribuição possui registros parciais e não representa necessariamente a totalidade do tráfego.'
            : 'A distribuição está limitada aos registros válidos disponíveis.'
        } Não é possível atribuir os erros HTTP consolidados a um host específico sem uma análise cruzada.`
    },

    /* 06 — INTENSIDADE OPERACIONAL */

    {
      id: 'intensity',
      title: 'Intensidade operacional',

      headline: peakHour
        ? `Maior intensidade às ${hourLabel(peakHour.hour)} UTC`
        : 'Pico horário não homologável',

      body: peakHour
        ? `A faixa horária de ${hourLabel(peakHour.hour)} UTC concentrou o maior volume acumulado, com ${fmt(peakHour.value)} requisições em ${fmt(peakHour.observedDays)} dias observados.`
        : 'Os registros disponíveis não permitem identificar um pico horário com cobertura comparável entre todas as faixas.',

      insight:
        'Utilizar a distribuição horária como referência para planejar manutenções e monitoramento, complementando a análise com registros operacionais e criticidade dos serviços.',

      limitation:
        `Cobertura de ${coverageText(current.distributionCoverage?.hourly?.observed ?? 0)}. Os horários são apresentados em UTC. Volume de requisições não equivale à utilização de CPU, memória ou capacidade computacional.`
    }
  ];

  const notes = {
  demand: valid(requestAverage)
    ? `${fmt(requestAverage)} por dia observado`
    : '—',

  stability: valid(v.http5xx)
    ? `${fmt(v.http5xx)} respostas 5xx`
    : '—',

  efficiency: valid(v.cacheHits)
    ? `${fmt(v.cacheHits)} requisições HIT`
    : '—',

  protection: valid(blockAverage)
    ? `${fmt(blockAverage)} bloqueios por dia observado`
    : '—',

  distribution: leaderHost
    ? `${fmt(leaderHost.value)} requisições registradas`
    : '—',

  intensity: peakHour
    ? `${fmt(peakHour.value)} requisições na faixa`
    : 'Cobertura horária insuficiente'
};

  const summary = [
    `O monitoramento contempla ${coverageText(observed)} para o indicador principal de requisições.`,

    observed > 0
      ? `O intervalo observado compreende ${dateLabel(current.observedFrom)} a ${dateLabel(current.observedTo)}, em UTC.`
      : 'Não há intervalo observado válido.',

    'Os indicadores representam a infraestrutura monitorada da ORI, e não exclusivamente o catálogo digital.',

    Number.isFinite(difference) && difference !== 0
      ? `O relatório HTTP e o relatório principal de requisições apresentam uma diferença de ${fmt(Math.abs(difference))} registros (${pct(differenceRate, 2)}). Os denominadores originais foram preservados. A amostragem adaptativa independente é uma possível explicação, ainda não comprovada.`
      : '',

    'Não são realizadas extrapolações para dias sem cobertura válida.'
  ]
    .filter(Boolean)
    .join(' ');

  return {
    title: 'Inteligência de Desempenho',
    source: PERFORMANCE_EDITORIAL_SOURCE,
    summary,
    readings,
    preview: readings.map(reading => ({
        ...reading,
        note: notes[reading.id] ?? '—'
    })),

    window: {
      windowFrom: current.observedFrom,
      windowTo: current.observedTo
    }
  };
}