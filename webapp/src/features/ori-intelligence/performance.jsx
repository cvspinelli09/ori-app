import React, { useState, useRef } from 'react';

import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';

import {
  buildPerformanceEditorial
} from './performanceEditorial.mjs';

import {
  printEditorial
} from './EditorialPrint.mjs';

import './performance.css';

const fmt = n =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR')
    : '—';

const pct = (n, digits = 1) =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }) + '%'
    : '—';

const dateLabel = value =>
  value
    ? value.slice(0, 10).split('-').reverse().join('/')
    : '—';

const SOURCE = 'ORI · Monitoramento de infraestrutura';

const COLORS = [
  '#2865aa',
  '#409b83',
  '#d5a24c',
  '#c45b50',
  '#8495ab',
  '#789bc5'
];

const KPI_CONFIG = [
  ['requests', 'Requisições'],
  ['http2xx', 'Respostas 2xx'],
  ['http3xx', 'Respostas 3xx'],
  ['http4xx', 'Erros 4xx'],
  ['http5xx', 'Erros 5xx'],
  ['errorRate', 'Taxa de erros 5xx', 1],
  ['cacheHitRate', 'Taxa de cache HIT', 2],
  ['blocks', 'Bloqueios observados']
];

function Card({ title, subtitle, action, children }) {
  return (
    <section className="ori-pf-card">
      <header className="ori-pf-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>

      {children}
    </section>
  );
}

function Source({ children }) {
  return (
    <div className="ori-pf-source">
      {children ?? SOURCE}
    </div>
  );
}

function Empty() {
  return (
    <div className="ori-pf-empty">
      Dados indisponíveis para o período.
    </div>
  );
}

function comparison(current, previous, key, digits) {
  if (
    current?.status?.[key] !== 'measured' ||
    previous?.status?.[key] !== 'measured'
  ) {
    return null;
  }

  const a = current.values[key];
  const b = previous.values[key];

  if (
    !Number.isFinite(a) ||
    !Number.isFinite(b)
  ) return null;

  const rate = digits !== undefined;

  if (!rate && b === 0) return null;

  const change = rate
    ? a - b
    : (a - b) / b * 100;

  return (
    (change > 0 ? '+' : '') +
    change.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    }) +
    (rate ? ' p.p.' : '%')
  );
}

function performanceKpiNote(current, key) {
  const v = current?.values ?? {};
  const c = current?.coverage ?? {};

  const valid = n =>
    Number.isFinite(n) && n >= 0;

  const average = (value, days) =>
    valid(value) && valid(days) && days > 0
      ? `${fmt(Math.round(value / days))} por dia observado`
      : '—';

  const share = (value, total) =>
    valid(value) && valid(total) &&
    total > 0 && value <= total
      ? `${pct(value / total * 100)} das respostas`
      : '—';

  const fraction = (value, total, unit) =>
    valid(value) && valid(total) &&
    total > 0 && value <= total
      ? `${fmt(value)} de ${fmt(total)} ${unit}`
      : '—';

  switch (key) {
    case 'requests':
      return average(
        v.requests,
        c.requests?.observed
      );

    case 'http2xx':
    case 'http3xx':
    case 'http4xx':
    case 'http5xx':
      return share(v[key], v.httpTotal);

    case 'errorRate':
      return fraction(
        v.http5xx,
        v.httpTotal,
        'respostas'
      );

    case 'cacheHitRate':
      return fraction(
        v.cacheHits,
        v.cacheTotal,
        'requisições'
      );

    case 'blocks':
      return average(
        v.blocks,
        c.blocks?.observed
      );

    default:
      return '—';
  }
}

function PerformanceKPIs({ performance }) {
  const current = performance?.current;

  return (
    <div className="ori-pf-kpis">
      {KPI_CONFIG.map(([key, label, digits]) => {
        const value = current?.values?.[key];


        return (
          <div className="ori-pf-kpi" key={key}>
            <span>{label}</span>

            <strong>
              {digits === undefined
                ? fmt(value)
                : pct(value, digits)}
            </strong>

            <small>
              {performanceKpiNote(current, key)}
            </small>
          </div>
        );
      })}
    </div>
  );
}

const TREND_LENSES = [
  {
    id: 'requests',
    label: 'Requisições',
    lines: [['requests', 'Requisições']]
  },
  {
    id: 'http',
    label: 'HTTP',
    lines: [
      ['http2xx', '2xx'],
      ['http3xx', '3xx'],
      ['http4xx', '4xx'],
      ['http5xx', '5xx']
    ]
  },
  {
    id: 'errors',
    label: 'Taxa de erros',
    rate: true,
    lines: [['errorRate', 'Erros 5xx']]
  },
  {
    id: 'cache',
    label: 'Cache',
    rate: true,
    lines: [['cacheHitRate', 'Cache HIT']]
  },
  {
    id: 'security',
    label: 'Segurança',
    lines: [['blocks', 'Bloqueios']]
  }
];

function InfrastructureTrend({ current }) {
  const [lens, setLens] = useState('requests');

  const config = TREND_LENSES.find(
    item => item.id === lens
  );

  const source = current?.series ?? [];

  const observed = row =>
    config.lines.some(([key]) =>
      Number.isFinite(row[key])
    );

  const first = source.findIndex(observed);

  let last = source.length - 1;

  while (
    last >= 0 &&
    !observed(source[last])
  ) last--;

  const series = first < 0
    ? []
    : source.slice(first, last + 1);

  return (
    <Card
      title="Evolução da Infraestrutura"
      subtitle="Comportamento ao longo do período"
    >
      <div className="ori-pf-lenses">
        {TREND_LENSES.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={lens === item.id}
            onClick={() => setLens(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="ori-pf-chart">
        {series.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={series}
              margin={{
                top: 8,
                right: 12,
                bottom: 0,
                left: -12
              }}
            >
              <CartesianGrid
                stroke="#e6edf5"
                vertical={false}
              />

              <XAxis
                dataKey="date"
                tickFormatter={v =>
                  dateLabel(v).slice(0, 5)
                }
                tick={{ fontSize: 10 }}
                minTickGap={20}
                axisLine={false}
                tickLine={false}
              />

              <YAxis
                tick={{ fontSize: 10 }}
                tickFormatter={v =>
                  config.rate ? pct(v) : fmt(v)
                }
                axisLine={false}
                tickLine={false}
              />

              <Tooltip
                labelFormatter={dateLabel}
                formatter={(value, name) => [
                  config.rate
                    ? pct(value, 2)
                    : fmt(value),
                  name
                ]}
              />

              {config.lines.map(([key, label], i) => (
                <Line
                  key={key}
                  type="linear"
                  dataKey={key}
                  name={label}
                  stroke={
                    key === 'http5xx' ||
                    key === 'errorRate'
                      ? '#c45b50'
                      : COLORS[i]
                  }
                  strokeWidth={2}
                  dot={series.length === 1}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : <Empty />}
      </div>

      <div className="ori-pf-legend">
        {config.lines.map(([key, label], i) => (
          <span key={key}>
            <i style={{
              background:
                key === 'http5xx' ||
                key === 'errorRate'
                  ? '#c45b50'
                  : COLORS[i]
            }} />
            {label}
          </span>
        ))}
      </div>

      <Source />
    </Card>
  );
}

function DistributionBars({
  rows,
  total,
  showShare = false
}) {
  const max = Math.max(
    0,
    ...rows.map(row => row.value)
  );

  if (!rows.length) return <Empty />;

  return (
    <div className="ori-pf-distribution">
      {rows.map((row, i) => (
        <div
          className="ori-pf-distribution-row"
          key={row.name}
        >
          <div className="ori-pf-distribution-label">
            <span>{row.name}</span>

            <strong>
              {fmt(row.value)}

              {showShare &&
                Number.isFinite(total) &&
                total > 0 && (
                  <small>
                    {pct(row.value / total * 100)}
                  </small>
                )}
            </strong>
          </div>

          <div className="ori-pf-bar">
            <i style={{
              width: `${
                max > 0
                  ? row.value / max * 100
                  : 0
              }%`,
              background:
                row.color ?? COLORS[i % COLORS.length]
            }} />
          </div>
        </div>
      ))}
    </div>
  );
}

const CACHE_LABELS = {
  dynamic: 'Dinâmico',
  none: 'Sem classificação',
  revalidated: 'Revalidado',
  miss: 'MISS',
  expired: 'Expirado',
  hit: 'HIT'
};

function CacheDistribution({ current }) {
  const values = current?.values ?? {};

  const rows = (
    current?.distributions?.cacheStatuses ?? []
  ).map(row => ({
    ...row,
    name: CACHE_LABELS[row.name] ?? row.name
  }));

  return (
    <Card
      title="Distribuição de Cache"
      subtitle="Classificação das requisições"
    >
      <DistributionBars
        rows={rows}
        total={values.cacheTotal}
        showShare
      />

      <Source />
    </Card>
  );
}

function HttpResponses({ current }) {
  const v = current?.values ?? {};

  const rows = [
    ['1xx', v.http1xx, '#8495ab'],
    ['2xx', v.http2xx, '#409b83'],
    ['3xx', v.http3xx, '#2865aa'],
    ['4xx', v.http4xx, '#d5a24c'],
    ['5xx', v.http5xx, '#c45b50']
  ]
    .filter(([, value]) =>
      Number.isFinite(value)
    )
    .map(([name, value, color]) => ({
      name,
      value,
      color
    }));

  return (
    <Card
      title="Respostas HTTP"
      subtitle="Distribuição por classe de resposta"
    >
      <DistributionBars
        rows={rows}
        total={v.httpTotal}
        showShare
      />

      <Source />
    </Card>
  );
}

function HostDistribution({ current }) {
  const rows =
    current?.distributions?.hosts ?? [];

  const coverage =
    current?.distributionCoverage?.hosts;

  return (
    <Card
      title="Distribuição por Host"
      subtitle={
        coverage?.partial
          ? 'Registros disponíveis · Cobertura parcial'
          : 'Demanda por serviço monitorado'
      }
    >
      <DistributionBars rows={rows} />

      <Source />
    </Card>
  );
}

const SECURITY_LABELS = {
  block: 'Bloqueios',
  challenge: 'Desafios',
  managed_challenge: 'Desafios gerenciados',
  js_challenge: 'Desafios JavaScript',
  log: 'Registros',
  allow: 'Permissões',
  skip: 'Exceções'
};

function SecurityDistribution({ current }) {
  const values = current?.values ?? {};

  const rows = (
    current?.distributions?.securityActions ?? []
  ).map(row => ({
    ...row,
    name: SECURITY_LABELS[row.name] ?? row.name
  }));

  return (
    <Card
      title="Segurança Digital"
      subtitle="Ações de proteção observadas"
    >
      <div className="ori-pf-feature">
        <strong>{fmt(values.blocks)}</strong>
        <span>Bloqueios observados</span>
      </div>

      <DistributionBars rows={rows} />

      <Source />
    </Card>
  );
}

function OperationalIntensity({ current }) {
  const rows =
    current?.distributions?.hours ?? [];

  const available = rows.some(
    row => Number.isFinite(row.value)
  );

  return (
    <Card
      title="Intensidade Operacional"
      subtitle="Distribuição horária · UTC"
    >
      <div className="ori-pf-chart">
        {available ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={rows}
              margin={{
                top: 8,
                right: 8,
                left: -15,
                bottom: 0
              }}
            >
              <CartesianGrid
                vertical={false}
                stroke="#e6edf5"
              />

              <XAxis
                dataKey="hour"
                tick={{ fontSize: 10 }}
                interval={3}
                tickFormatter={h =>
                  String(h).padStart(2, '0') + 'h'
                }
                axisLine={false}
                tickLine={false}
              />

              <YAxis
                tick={{ fontSize: 10 }}
                tickFormatter={fmt}
                axisLine={false}
                tickLine={false}
              />

              <Tooltip
                labelFormatter={h =>
                  String(h).padStart(2, '0') + 'h UTC'
                }
                formatter={v => [
                  fmt(v),
                  'Requisições'
                ]}
              />

              <Bar
                dataKey="value"
                fill="#2865aa"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : <Empty />}
      </div>

      <Source />
    </Card>
  );
}

function PerformanceEditorial({ performance }) {
  const dialogRef = useRef(null);

  const editorial =
    buildPerformanceEditorial(performance);

  function openEditorial() {
    if (editorial && dialogRef.current) {
      dialogRef.current.showModal();
    }
  }

  function closeEditorial() {
    dialogRef.current?.close();
  }

  function handlePrint() {
    if (!editorial) return;

    printEditorial({
      title: editorial.title,
      summary: editorial.summary,
      readings: editorial.readings,
      window: editorial.window,
      source: editorial.source
    });
  }

  return (
    <>
      <Card
        title="Leituras Executivas"
        subtitle="Interpretação dos indicadores de desempenho"
        action={editorial && (
            <button
            type="button"
            className="ori-pf-editorial-cta"
            onClick={openEditorial}
            >
            Ler boletim completo →
            </button>
        )}
        >
        {editorial ? (
            <div className="ori-pf-editorial-preview">
            {editorial.preview.map(reading => (
                <article
                className="ori-pf-editorial-item"
                key={reading.id}
                >
                <h4>{reading.title}</h4>
                <p>{reading.headline}</p>
                <small>{reading.note}</small>
                </article>
            ))}
            </div>
        ) : <Empty />}

        </Card>

      <dialog
        ref={dialogRef}
        className="ori-pf-editorial-dialog"
        aria-labelledby="ori-pf-editorial-title"
        onClick={event => {
          if (event.target === event.currentTarget) {
            closeEditorial();
          }
        }}
      >
        {editorial && (
          <div className="ori-pf-editorial-panel">

            <header className="ori-pf-editorial-header">
              <div>
                <span>ORI INTELLIGENCE</span>

                <h2 id="ori-pf-editorial-title">
                  {editorial.title}
                </h2>

                <p>
                  Boletim executivo de infraestrutura digital
                </p>
              </div>

              <button
                type="button"
                className="ori-pf-editorial-close"
                aria-label="Fechar boletim"
                onClick={closeEditorial}
              >
                ×
              </button>
            </header>

            <div className="ori-pf-editorial-content">

              <section className="ori-pf-editorial-summary">
                <h3>Contexto analítico</h3>
                <p>{editorial.summary}</p>
              </section>

              <div className="ori-pf-editorial-grid">
                {editorial.readings.map((reading, index) => (
                  <article
                    className="ori-pf-editorial-reading"
                    key={reading.id}
                  >
                    <span className="ori-pf-editorial-index">
                      {String(index + 1).padStart(2, '0')}
                    </span>

                    <h3>{reading.title}</h3>

                    <strong>
                      {reading.headline}
                    </strong>

                    <p>{reading.body}</p>

                    <div className="ori-pf-editorial-insight">
                      <h4>Leitura gerencial</h4>
                      <p>{reading.insight}</p>
                    </div>

                    <div className="ori-pf-editorial-limitation">
                      <h4>Metodologia e abrangência</h4>
                      <p>{reading.limitation}</p>
                    </div>
                  </article>
                ))}
              </div>

            </div>

            <footer className="ori-pf-editorial-footer">
              <span>{editorial.source}</span>

              <button
                type="button"
                onClick={handlePrint}
              >
                Imprimir / Salvar PDF
              </button>
            </footer>

          </div>
        )}
      </dialog>
    </>
  );
}

export function PerformanceAnalytics({ data }) {
  const performance = data?.performance;
  const current = performance?.current;

  const observed = current?.observedDays ?? 0;

  const expected =
    current?.expectedDays ??
    data?.window?.days ??
    null;

  const securityDays =
    current?.coverage?.blocks?.observed ?? 0;

  return (
    <div className="ori-pf">

      <div className="ori-pf-coverage">
        <span>
          Cobertura histórica: {observed} de{' '}
          {expected ?? '—'} dias
        </span>

        {observed > 0 && (
          <span>
            {dateLabel(current.observedFrom)}
            {' a '}
            {dateLabel(current.observedTo)}
            {' · UTC'}
          </span>
        )}

        <span>
          Segurança: {securityDays} de{' '}
          {expected ?? '—'} dias
        </span>
      </div>

      <PerformanceKPIs
        performance={performance}
      />

      <div className="ori-pf-middle">
        <InfrastructureTrend current={current} />
        <CacheDistribution current={current} />
        <HttpResponses current={current} />
      </div>

      <div className="ori-pf-bottom">
        <HostDistribution current={current} />
        <SecurityDistribution current={current} />
        <OperationalIntensity current={current} />
        <PerformanceEditorial performance={performance} />
      </div>

    </div>
  );
}