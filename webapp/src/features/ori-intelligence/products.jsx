import React, { useState } from 'react';

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

import { RankingDrawerButton } from './RankingDrawer.jsx';

import './products.css';

const fmt = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 1
});

const number = value =>
  Number.isFinite(value) ? fmt.format(value) : '—';

const events = {
  views: 'view_item',
  lists: 'view_item_list',
  searches: 'search',
  filters: 'catalog_filter_applied',
  families: 'family_viewed'
};

function validRows(snapshot) {
  return snapshot?.state === 'ok' &&
    snapshot.complete === true &&
    Array.isArray(snapshot.rows)
    ? snapshot.rows
    : null;
}

function eventCount(reports, event) {
  const rows = validRows(reports?.catalog_events);

  if (!rows) return null;

  const row = rows.find(
    r => r.dimensions?.eventName === event
  );

  if (!row) return 0;

  return Number.isFinite(row.metrics?.eventCount)
    ? row.metrics.eventCount
    : null;
}

function distinctProducts(reports) {
  const rows = validRows(reports?.catalog_products);

  if (!rows) return null;

  return new Set(
    rows
      .filter(r => r.metrics?.itemsViewed > 0)
      .map(r => r.dimensions?.itemId)
      .filter(Boolean)
  ).size;
}

function buildMetrics(reports, ranking, metadataStatus) {
  const result = {};

  for (const [key, event] of Object.entries(events)) {
    result[key] = eventCount(reports, event);
  }

  result.products = distinctProducts(reports);

  const metadataAvailable =
    metadataStatus === 'measured' &&
    result.products !== null &&
    ranking?.products?.length === result.products &&
    ranking.products.every(p => p.matched);

  result.brands = metadataAvailable
    ? new Set(
        ranking.products.flatMap(p => p.brands ?? [])
      ).size
    : null;

  result.categories = metadataAvailable
    ? new Set(
        ranking.products.flatMap(p => p.categories ?? [])
      ).size
    : null;

  return result;
}

const KPI_DEFS = [
  ['views', 'Visualizações de produtos'],
  ['products', 'Produtos distintos visualizados'],
  ['lists', 'Eventos de exibição em listas'],
  ['searches', 'Pesquisas realizadas'],
  ['filters', 'Filtros aplicados'],
  ['families', 'Eventos de visualização de famílias'],
  ['brands', 'Marcas visualizadas'],
  ['categories', 'Categorias visualizadas']
];

function comparison(current, previous) {
  if (
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) {
    return null;
  }

  return 100 * (current - previous) / previous;
}

function ProductKpis({ current, previous }) {
  return (
    <div className="dig05-kpis">
      {KPI_DEFS.map(([key, label]) => {
        const change = comparison(
          current[key],
          previous[key]
        );

        return (
          <article
            className="dig05-card prod-kpi"
            key={key}
          >
            <span className="prod-kpi-label">
              {label}
            </span>

            <strong>
              {number(current[key])}
            </strong>

            <small>
              {change === null
                ? 'Comparação indisponível'
                : `${change > 0 ? '+' : ''}${number(change)}% vs. anterior`}
            </small>
          </article>
        );
      })}
    </div>
  );
}

function buildSeries(data) {
  const snapshot =
    data.analytics?.reports?.current?.catalog_events_daily;

  const rows = validRows(snapshot);

  if (!rows) return [];

  const lookup = new Map();

  for (const row of rows) {
    const raw = row.dimensions?.date;

    if (typeof raw !== 'string') continue;

    const date = /^\d{8}$/.test(raw)
      ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`
      : raw;

    const event = row.dimensions?.eventName;

    const key = Object.keys(events).find(
      k => events[k] === event
    );

    if (!key) continue;

    if (!Number.isFinite(row.metrics?.eventCount)) {
      continue;
    }

    if (!lookup.has(date)) {
      lookup.set(date, {});
    }

    const point = lookup.get(date);

    if (Object.hasOwn(point, key)) {
      return [];
    }

    point[key] = row.metrics.eventCount;
  }

  return (data.series ?? []).map(point => {
    const observed = lookup.get(point.date);

    return {
      date: point.date,
      views: observed?.views ?? null,
      lists: observed?.lists ?? null,
      searches: observed?.searches ?? null,
      filters: observed?.filters ?? null,
      families: observed?.families ?? null
    };
  });
}

const TREND_LENSES = [
  ['views', 'Visualizações'],
  ['lists', 'Listas'],
  ['searches', 'Pesquisas'],
  ['filters', 'Filtros'],
  ['families', 'Famílias']
];

function ProductTrend({ data }) {
  const [lens, setLens] = useState('views');

  const series = buildSeries(data);

  const observed = series.filter(
    p => Number.isFinite(p[lens])
  );

  const chartData = observed.length
    ? series.filter(p =>
        p.date >= observed[0].date &&
        p.date <= observed.at(-1).date
      )
    : [];

  const dateLabel = value => {
    const [year, month, day] = String(value).split('-');
    return `${day}.${month}.${year.slice(-2)}`;
  };

  return (
    <article className="dig05-card prod-trend">
      <div className="prod-header">
        <h2>Evolução do interesse</h2>
        <small>
          ORI · Inteligência de navegação · {observed.length}/{series.length} dias
        </small>
      </div>

      <div className="prod-lenses">
        {TREND_LENSES.map(([key, label]) => (
          <button
            key={key}
            className={lens === key ? 'active' : ''}
            onClick={() => setLens(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="prod-chart">
        {chartData.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
                data={chartData}
                margin={{ top: 8, right: 22, bottom: 8, left: 0 }}
            >
              <CartesianGrid
                stroke="#e5eaf0"
                strokeDasharray="3 3"
                vertical={false}
              />

              <XAxis
                dataKey="date"
                tickFormatter={dateLabel}
                tick={{ fontSize: 10 }}
              />

              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10 }}
              />

              <Tooltip
                labelFormatter={dateLabel}
                formatter={value => [
                  number(value),
                  TREND_LENSES.find(l => l[0] === lens)?.[1]
                ]}
              />

              <Line
                dataKey={lens}
                stroke="#2868b4"
                strokeWidth={2}
                type="linear"
                dot={chartData.length === 1}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="prod-empty">
            Série diária indisponível.
          </div>
        )}
      </div>
    </article>
  );
}

function RankRows({
  rows = [],
  metric = 'views',
  images = false,
  pageSize = 7
}) {
  const [page, setPage] = useState(0);

  const sorted = rows
    .filter(r =>
      Number.isFinite(r[metric]) && r[metric] > 0
    )
    .slice()
    .sort((a, b) => b[metric] - a[metric]);

  const pages = Math.max(
    1,
    Math.ceil(sorted.length / pageSize)
  );

  const currentPage = Math.min(page, pages - 1);

  const visible = sorted.slice(
    currentPage * pageSize,
    currentPage * pageSize + pageSize
  );

  const max = sorted[0]?.[metric] ?? 1;

  return (
    <div className="prod-ranking">
      {visible.length ? visible.map((row, index) => (
        <div
          className={`prod-rank-row ${images ? 'with-image' : ''}`}
          key={row.code ?? row.id ?? row.name ?? index}
        >
          {images && (
            row.image ? (
              <img
                src={row.image}
                alt=""
                loading="lazy"
                className="prod-thumb"
                onError={e => {
                  e.currentTarget.style.visibility = 'hidden';
                }}
              />
            ) : (
              <span className="prod-thumb"/>
            )
          )}

          <div
            className="prod-rank-label"
            title={row.description ?? row.name}
          >
            <strong>
              {row.code ?? row.name ?? row.itemId}
            </strong>

            {images && row.description && (
              <small>{row.description}</small>
            )}
          </div>

          <span className="prod-bar">
            <i style={{
              width: `${100 * row[metric] / max}%`
            }}/>
          </span>

          <b>{number(row[metric])}</b>
        </div>
      )) : (
        <div className="prod-empty">
          Dados indisponíveis.
        </div>
      )}

      {pages > 1 && (
        <div className="prod-pagination">
          <button
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >‹</button>

          <span>{currentPage + 1}/{pages}</span>

          <button
            disabled={currentPage >= pages - 1}
            onClick={() => setPage(currentPage + 1)}
          >›</button>
        </div>
      )}
    </div>
  );
}

function ProductRanking({ data }) {
  return (
    <article className="dig05-card prod-rank-card">
      <div className="prod-header">
        <h2>Ranking de produtos</h2>
        <small>Itens visualizados</small>
      </div>

      <RankRows
        rows={data.ranking?.products}
        images
        pageSize={6}
      />

      <RankingDrawerButton
        title="Ranking de produtos"
        rows={data.ranking?.products}
        metricLabel="Visualizações"
        products
        window={data.analytics?.window}
      />

    </article>
  );
}

function BrandRanking({ data }) {
  return (
    <article className="dig05-card prod-rank-card">
      <div className="prod-header">
        <h2>Interesse por marca</h2>
        <small>Visualizações</small>
      </div>

      <RankRows
        rows={data.ranking?.brands}
        pageSize={8}
      />
      <RankingDrawerButton
        title="Interesse por marca"
        rows={data.ranking?.brands}
        metricLabel="Visualizações"
        window={data.analytics?.window}
      />
    </article>
  );
}

function CategoryRanking({ data }) {
  const [lens, setLens] = useState('categories');

  return (
    <article className="dig05-card prod-rank-card">
      <div className="prod-header">
        <h2>Categoria e linha</h2>
        <small>Visualizações</small>
      </div>

      <div className="prod-lenses">
        <button
          className={lens === 'categories' ? 'active' : ''}
          onClick={() => setLens('categories')}
        >
          Categorias
        </button>

        <button
          className={lens === 'lines' ? 'active' : ''}
          onClick={() => setLens('lines')}
        >
          Linhas
        </button>
      </div>

      <RankRows
        key={lens}
        rows={data.ranking?.[lens]}
        pageSize={6}
      />
      <RankingDrawerButton
        key={lens}
        title={
          lens === 'categories'
            ? 'Interesse por categoria'
            : 'Interesse por linha'
        }
        rows={data.ranking?.[lens]}
        metricLabel="Visualizações"
        window={data.analytics?.window}
      />
    </article>
  );
}

function ProductEditorial({ data, current }) {
  const [open, setOpen] = useState(false);

  const top = rows =>
    (rows ?? [])
      .slice()
      .sort((a, b) => b.views - a.views)
      .find(r => r.views > 0);

  const product = top(data.ranking?.products);
  const brand = top(data.ranking?.brands);
  const category = top(data.ranking?.categories);

  const stories = [
    [
      'INTERESSE',
      Number.isFinite(current.views)
        ? `${number(current.views)} eventos de visualização`
        : 'Dados indisponíveis'
    ],
    [
      'ABRANGÊNCIA',
      Number.isFinite(current.products)
        ? `${number(current.products)} produtos distintos visualizados`
        : 'Dados indisponíveis'
    ],
    [
      'PRODUTO LÍDER',
      product
        ? `${product.code ?? product.itemId} · ${number(product.views)} visualizações`
        : 'Dados indisponíveis'
    ],
    [
      'MARCA LÍDER',
      brand
        ? `${brand.name} · ${number(brand.views)} visualizações associadas`
        : 'Dados indisponíveis'
    ],
    [
      'CATEGORIA LÍDER',
      category
        ? `${category.name} · ${number(category.views)} visualizações`
        : 'Dados indisponíveis'
    ],
    [
      'INTENÇÃO',
      Number.isFinite(current.searches)
        ? `${number(current.searches)} pesquisas realizadas`
        : 'Dados indisponíveis'
    ]
  ];

  const headlines = (
    <div className="prod-headlines">
      {stories.map(([label, text]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{text}</strong>
        </div>
      ))}
    </div>
  );

  return (
    <article className="dig05-card prod-editorial">
      <div className="prod-header">
        <h2>Leituras Executivas</h2>
        <small>Boletim</small>
      </div>

      {headlines}

      <button
        className="prod-link"
        onClick={() => setOpen(true)}
      >
        Ler boletim completo →
      </button>

      {open && (
        <div
          className="prod-overlay"
          onClick={() => setOpen(false)}
        >
          <aside
            className="prod-drawer"
            role="dialog"
            aria-label="Boletim de produtos"
            onClick={e => e.stopPropagation()}
          >
            <div className="prod-header">
              <h2>Inteligência de produtos</h2>

              <button onClick={() => setOpen(false)}>
                Fechar ×
              </button>
            </div>

            {headlines}

            <p>
              Fonte: relatórios de navegação persistidos e cadastro
              de produtos ORI.
            </p>

            <p>
              Um produto pode estar associado a várias
              marcas e linhas. Os totais dessas classificações
              não são necessariamente aditivos.
            </p>

            <p>
              Visualizações e pesquisas representam interesse
              observado, não vendas realizadas.
            </p>
          </aside>
        </div>
      )}
    </article>
  );
}

export function ProductsAnalytics({ data }) {
  const reports = data.analytics?.reports;

  const current = buildMetrics(
    reports?.current,
    data.ranking,
    data.productMetadataStatus
  );

  const previous = buildMetrics(
    reports?.previous,
    null,
    null
  );

  return (
    <div className="dig05-products">
      <ProductKpis
        current={current}
        previous={previous}
      />

      <div className="dig05-mid">
        <ProductTrend data={data}/>
        <ProductRanking data={data}/>
      </div>

      <div className="dig05-bottom">
        <BrandRanking data={data}/>
        <CategoryRanking data={data}/>
        <ProductEditorial
          data={data}
          current={current}
        />
      </div>
    </div>
  );
}
