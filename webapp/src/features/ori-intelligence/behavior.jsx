
import React, { useState, useEffect, useRef } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

import { RankingDrawerButton } from './RankingDrawer.jsx';
import CatalogHeatmap from './CatalogHeatmap.jsx';
import { printEditorial } from './EditorialPrint.mjs';
import './behavior.css';

const fmt = value =>
  Number.isFinite(value)
    ? new Intl.NumberFormat('pt-BR').format(value)
    : '—';

const COLORS = [
  '#2865aa',
  '#36a2b8',
  '#8298b5',
  '#65a88b',
];

const EVENTS = {
  view_item_list: 'Listagens de produtos',
  view_item: 'Visualizações de produtos',
  search: 'Pesquisas',
  catalog_filter_applied: 'Filtros aplicados',
  family_viewed: 'Famílias visualizadas',
  pdf_requested: 'PDFs solicitados',
  pdf_ready: 'PDFs gerados',
  pdf_print_requested: 'Impressões solicitadas',
  selection_saved: 'Seleções salvas',
  lead_registered: 'Leads registrados',
  contact_clicked: 'Cliques de contato',
  contact_submitted: 'Contatos enviados',
};

const KPI_DEFS = [
  ['total', 'Interações'],
  ['search', 'Pesquisas'],
  ['catalog_filter_applied', 'Filtros aplicados'],
  ['family_viewed', 'Famílias visualizadas'],
  ['pdf_requested', 'PDFs solicitados'],
  ['pdf_ready', 'PDFs gerados'],
  ['pdf_print_requested', 'Impressões solicitadas'],
  ['selection_saved', 'Seleções salvas'],
];

const LENSES = [
  {
    id: 'interactions',
    label: 'Interações',
    series: [
      ['total', 'Total de interações'],
    ],
  },
  {
    id: 'search',
    label: 'Pesquisa',
    series: [
      ['search', 'Pesquisas'],
      ['catalog_filter_applied', 'Filtros'],
    ],
  },
  {
    id: 'navigation',
    label: 'Navegação',
    series: [
      ['view_item_list', 'Listagens'],
      ['view_item', 'Produtos'],
      ['family_viewed', 'Famílias'],
    ],
  },
  {
    id: 'documents',
    label: 'Documentos',
    series: [
      ['pdf_requested', 'PDFs solicitados'],
      ['pdf_ready', 'PDFs gerados'],
      ['pdf_print_requested', 'Impressões'],
      ['selection_saved', 'Seleções'],
    ],
  },
];

function getReport(data, name, position = 'current') {
  const reports = data?.analytics?.reports;

  return (
    reports?.[position]?.[name] ??
    reports?.[name]?.[position] ??
    null
  );
}

function validRows(report) {
  return report?.state === 'ok' &&
    report?.complete === true &&
    Array.isArray(report.rows)
    ? report.rows
    : null;
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function buildEvents(report) {
  const rows = validRows(report);

  if (!rows) return null;

  const result = {};

  for (const row of rows) {
    const key = row.dimensions?.eventName;
    const value = count(row.metrics?.eventCount);

    if (!key || value === null || key in result) {
      return null;
    }

    if (Object.hasOwn(EVENTS, key)) {
      result[key] = value;
    }
  }

  result.total = Object.values(result)
    .reduce((sum, value) => sum + value, 0);

  return result;
}

function eventValue(events, key) {
  return events ? events[key] ?? 0 : null;
}

function comparison(current, previous) {
  if (
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) {
    return null;
  }

  return (current / previous - 1) * 100;
}

function isoDate(value) {
  const text = String(value ?? '');

  return /^\d{8}$/.test(text)
    ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`
    : /^\d{4}-\d{2}-\d{2}$/.test(text)
      ? text
      : null;
}

function dateLabel(value) {
  if (!value) return '';

  const [year, month, day] = value.split('-');

  return `${day}.${month}.${year.slice(2)}`;
}

function buildDaily(data) {
  const rows = validRows(
    getReport(data, 'catalog_events_daily')
  );

  if (!rows) return [];

  const days = new Map();
  const seen = new Set();

  for (const row of rows) {
    const date = isoDate(row.dimensions?.date);
    const event = row.dimensions?.eventName;
    const value = count(row.metrics?.eventCount);

    if (!date || !event || value === null) {
      return [];
    }

    const key = `${date}:${event}`;

    if (seen.has(key)) return [];
    seen.add(key);

    if (!Object.hasOwn(EVENTS, event)) continue;

    if (!days.has(date)) {
      days.set(date, {
        date,
        total: 0,
        ...Object.fromEntries(
          Object.keys(EVENTS).map(key => [key, 0])
        ),
      });
    }

    const target = days.get(date);

    target[event] = value;
    target.total += value;
  }

  const observed = [...days.keys()].sort();

  if (!observed.length) return [];

  const start = observed[0];
  const end = observed.at(-1);

  const result = [];

  for (
    let time = Date.parse(`${start}T00:00:00Z`);
    time <= Date.parse(`${end}T00:00:00Z`);
    time += 86400000
  ) {
    const date = new Date(time)
      .toISOString().slice(0, 10);

    result.push(
      days.get(date) ?? {
        date,
        total: null,
        ...Object.fromEntries(
          Object.keys(EVENTS).map(key => [key, null])
        ),
      }
    );
  }

  return result;
}

function buildHours(data) {
  const rows = validRows(
    getReport(data, 'catalog_hours')
  );

  if (!rows) return [];

  const hours = new Map();

  for (const row of rows) {
    const rawHour = String(row.dimensions?.hour ?? '');
    const hour = Number(rawHour);
    const value = count(row.metrics?.eventCount);

    if (
      !/^\d{1,2}$/.test(rawHour) ||
      !Number.isInteger(hour) ||
      hour < 0 ||
      hour > 23 ||
      value === null ||
      hours.has(hour)
    ) {
      return [];
    }

    hours.set(hour, value);
  }

  return Array.from({ length: 24 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, '0')}h`,
    events: hours.get(hour) ?? 0,
  }));
}

function buildPages(data) {
  const rows = validRows(
    getReport(data, 'catalog_pages')
  );

  if (!rows) return [];

  return rows
    .map(row => ({
      name: row.dimensions?.pagePath,
      value: count(row.metrics?.screenPageViews),
    }))
    .filter(row =>
      row.name && row.value !== null
    )
    .sort((a, b) => b.value - a.value);
}

function Empty({ children = 'Dados indisponíveis no período.' }) {
  return (
    <div className="ori-bh-empty">
      {children}
    </div>
  );
}

function BehaviorKPIs({ current, previous }) {
  return (
    <div className="ori-bh-kpis">
      {KPI_DEFS.map(([key, label]) => {
        const value = eventValue(current, key);
        const prior = eventValue(previous, key);
        const delta = comparison(value, prior);

        return (
          <article className="ori-bh-kpi" key={key}>
            <span className="ori-bh-kpi-label">
              {label}
            </span>

            <strong className="ori-bh-kpi-value">
              {fmt(value)}
            </strong>

            <span className="ori-bh-kpi-delta">
              {delta === null
                ? 'Sem comparação'
                : `${delta > 0 ? '+' : ''}${delta.toLocaleString(
                    'pt-BR',
                    { maximumFractionDigits: 1 }
                  )}% vs. anterior`}
            </span>
          </article>
        );
      })}
    </div>
  );
}

function BehaviorTrend({ data }) {
  const [lens, setLens] = useState('interactions');

  const series = buildDaily(data);
  const selected = LENSES.find(item => item.id === lens);

  return (
    <section className="ori-bh-card ori-bh-chart-card">
      <header className="ori-bh-card-head">
        <h3>Evolução Comportamental</h3>
        <p>Interações registradas ao longo do período</p>
      </header>

      <nav className="ori-bh-lenses">
        {LENSES.map(item => (
          <button
            key={item.id}
            type="button"
            className={lens === item.id ? 'active' : ''}
            aria-pressed={lens === item.id}
            onClick={() => setLens(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="ori-bh-chart">
        {!series.length ? (
          <Empty />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={series}
              margin={{ top: 10, right: 16, bottom: 5, left: 0 }}
            >
              <CartesianGrid
                stroke="#e8edf3"
                vertical={false}
              />

              <XAxis
                dataKey="date"
                tickFormatter={dateLabel}
                tick={{ fontSize: 10 }}
                minTickGap={24}
                axisLine={false}
                tickLine={false}
              />

              <YAxis
                width={38}
                allowDecimals={false}
                tick={{ fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />

              <Tooltip
                labelFormatter={dateLabel}
                formatter={value => fmt(value)}
              />

              <Legend wrapperStyle={{ fontSize: 10 }} />

              {selected.series.map(([key, name], i) => (
                <Line
                  key={key}
                  dataKey={key}
                  name={name}
                  type="linear"
                  stroke={COLORS[i]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <footer className="ori-bh-foot">
        ORI · Inteligência de navegação · Dias sem observação preservados como lacunas.
      </footer>
    </section>
  );
}

function UsageIntensity({ data }) {
  const hours = buildHours(data);

  const peak = hours.length
    ? hours.reduce((a, b) =>
        b.events > a.events ? b : a
      )
    : null;

  return (
    <section className="ori-bh-card ori-bh-chart-card">
      <header className="ori-bh-card-head">
        <h3>Intensidade de Utilização</h3>
        <p>Distribuição das interações por hora</p>
      </header>

      <div className="ori-bh-peak">
        <span>Horário de maior atividade</span>
        <strong>
          {peak && peak.events > 0 ? peak.hour : '—'}
        </strong>
        <span>
          {peak ? `${fmt(peak.events)} eventos` : ''}
        </span>
      </div>

      <div className="ori-bh-chart">
        {!hours.length ? (
          <Empty />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={hours}
              margin={{ top: 8, right: 10, bottom: 5, left: 0 }}
            >
              <CartesianGrid
                stroke="#e8edf3"
                vertical={false}
              />

              <XAxis
                dataKey="hour"
                interval={2}
                tick={{ fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />

              <YAxis
                width={38}
                allowDecimals={false}
                tick={{ fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />

              <Tooltip
                formatter={value => [fmt(value), 'Eventos']}
              />

              <Bar
                dataKey="events"
                name="Eventos"
                fill="#438dcc"
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <footer className="ori-bh-foot">
        ORI · Inteligência de navegação · Horário de São Paulo · Distribuição acumulada.
      </footer>
    </section>
  );
}

function Ranking({ rows, pageSize = 6 }) {
  const [page, setPage] = useState(0);

  const valid = rows
    .filter(row =>
      Number.isFinite(row.value) && row.value > 0
    )
    .sort((a, b) => b.value - a.value);

  const pages = Math.max(
    1,
    Math.ceil(valid.length / pageSize)
  );

  const currentPage = Math.min(page, pages - 1);
  const max = valid[0]?.value ?? 1;

  if (!valid.length) return <Empty />;

  return (
    <>
      <div className="ori-bh-ranking">
        {valid
          .slice(
            currentPage * pageSize,
            (currentPage + 1) * pageSize
          )
          .map((row, i) => (
            <div className="ori-bh-rank-row" key={row.name}>
              <div className="ori-bh-rank-label">
                <span>
                  <small>
                    {currentPage * pageSize + i + 1}.
                  </small>
                  {row.name}
                </span>

                <strong>{fmt(row.value)}</strong>
              </div>

              <div className="ori-bh-rank-track">
                <div style={{
                  width: `${row.value / max * 100}%`
                }} />
              </div>
            </div>
          ))}
      </div>

      {pages > 1 && (
        <div className="ori-bh-pagination">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            ‹
          </button>

          <span>{currentPage + 1}/{pages}</span>

          <button
            type="button"
            disabled={currentPage >= pages - 1}
            onClick={() => setPage(currentPage + 1)}
          >
            ›
          </button>
        </div>
      )}
    </>
  );
}

function InteractionRanking({ events, data }) {
  const rows = events
    ? Object.entries(EVENTS).map(([key, name]) => ({
        name,
        value: eventValue(events, key),
      }))
    : [];

  return (
    <section className="ori-bh-card ori-bh-lower-card">
      <header className="ori-bh-card-head">
        <h3>Ranking de Interações</h3>
        <p>Eventos por tipo de atividade</p>
      </header>

      <Ranking rows={rows} />
      <RankingDrawerButton title="Ranking de Interações"
        rows={rows} metric="value" metricLabel="Eventos"
        reportType="interactions" window={data.analytics?.window} />

      <footer className="ori-bh-foot">
        ORI · Inteligência de navegação · Contagem de eventos.
      </footer>
    </section>
  );
}

function NavigationRanking({ data }) {
  const rows = buildPages(data);

  const labels = {
    '/': 'Página inicial do catálogo',
    '/catalogo': 'Catálogo de produtos',
    '/catalogo/pdf': 'Geração de catálogo',
  };

  const total = rows.length
    ? rows.reduce((sum, row) => sum + row.value, 0)
    : null;

  return (
    <section className="ori-bh-card ori-bh-lower-card">
      <header className="ori-bh-card-head">
        <h3>Navegação e Páginas</h3>
        <p>Distribuição de visualizações</p>
      </header>

      <div className="ori-bh-page-total">
        <strong>{fmt(total)}</strong>
        <span>Visualizações de páginas</span>
      </div>

      <Ranking
        rows={rows.map(row => ({
          ...row,
          name: labels[row.name] ?? row.name,
        }))}
      />

      <RankingDrawerButton title="Navegação e Páginas"
        rows={rows.map(row => ({ ...row, name: labels[row.name] ?? row.name }))}
        metric="value" metricLabel="Visualizações" reportType="pages"
        window={data.analytics?.window} />
      <footer className="ori-bh-foot">
        ORI · Inteligência de navegação · Páginas do escopo catalogado.
      </footer>
    </section>
  );
}

function UserExperience() {
  const indicators = [
    'Cliques de frustração',
    'Cliques sem resposta',
    'Retornos rápidos',
    'Erros de JavaScript',
  ];

  return (
    <section className="ori-bh-card ori-bh-lower-card">
      <header className="ori-bh-card-head">
        <h3>Experiência de Utilização</h3>
        <p>Indicadores de fricção digital</p>
      </header>

      <div className="ori-bh-experience">
        {indicators.map(label => (
          <div key={label}>
            <span>{label}</span>
            <strong>—</strong>
          </div>
        ))}
      </div>

      <div className="ori-bh-info">
        Indicadores aguardando validação do escopo
        exclusivo do catálogo.
      </div>

      <footer className="ori-bh-foot">
        ORI · Inteligência comportamental · Sem atribuição de métricas institucionais.
      </footer>
    </section>
  );
}

function EditorialDrawer({ readings, data, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;

    dialog.showModal();

    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);

  const w = data.analytics?.window;
  const from = w?.startDate ?? w?.windowFrom ?? w?.from;
  const to = w?.endDate ?? w?.windowTo ?? w?.to;

  function handlePrint() {
  const esc = value => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const period = from && to
    ? `${dateLabel(String(from).slice(0, 10))} a ${dateLabel(String(to).slice(0, 10))}`
    : 'Período selecionado no painel';

  const logoUrl = new URL(
    `${import.meta.env.BASE_URL}assets/logo.png`,
    window.location.origin
  ).href;

  const issued = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo'
  });

  const articles = readings.map((reading, i) => `
    <article>
      <div class="section-label">
        ${String(i + 1).padStart(2, '0')} · ${esc(reading.title)}
      </div>

      <h2>${esc(reading.headline)}</h2>

      <h3>Interpretação</h3>
      <p>${esc(reading.body)}</p>

      <div class="strategy">
        <strong>Perspectiva estratégica</strong>
        <p>${esc(reading.insight)}</p>
      </div>

      ${reading.limitation ? `
        <p class="note">
          <strong>Nota metodológica:</strong>
          ${esc(reading.limitation)}
        </p>
      ` : ''}

      <div class="source">
        ${reading.title === 'Experiência digital'
          ? 'ORI · Inteligência comportamental · Escopo em validação'
          : 'ORI · Inteligência de navegação · Catálogo ORI · Dados persistidos'}
      </div>
    </article>
  `).join('');

  const printWindow = window.open(
    '',
    '_blank',
    'width=1000,height=850'
  );

  if (!printWindow) {
    alert('Permita pop-ups para imprimir o boletim.');
    return;
  }

  printWindow.opener = null;

  printWindow.document.open();

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
      <meta charset="UTF-8">
      <title>ORI Intelligence — Boletim Comportamental</title>

      <style>
        @page {
          size: A4 portrait;
          margin: 15mm 14mm 16mm;
        }

        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 10pt;
          line-height: 1.55;
          color: #344054;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        .report-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-bottom: 2.5pt solid #2865aa;
          padding-bottom: 12pt;
          margin-bottom: 20pt;
        }

        .identity {
          display: flex;
          align-items: center;
          gap: 14pt;
        }

        .identity img {
          width: 65pt;
          height: 48pt;
          object-fit: contain;
        }

        .brand {
          font-size: 17pt;
          font-weight: bold;
          color: #123354;
        }

        .subtitle {
          font-size: 9pt;
          color: #667085;
        }

        .document-type {
          text-align: right;
          font-size: 8pt;
          color: #667085;
        }

        h1 {
          font-size: 22pt;
          color: #123354;
          margin: 0 0 5pt;
        }

        .period {
          font-size: 10pt;
          color: #667085;
          margin-bottom: 16pt;
        }

        .summary {
          padding: 12pt;
          background: #f1f5f9;
          border-left: 3pt solid #2865aa;
          margin-bottom: 20pt;
          break-inside: avoid;
        }

        .summary p {
          margin: 5pt 0 0;
        }

        article {
          border-top: 1pt solid #dce4ec;
          padding: 16pt 0;
          break-inside: avoid;
        }

        .section-label {
          font-size: 8pt;
          font-weight: bold;
          text-transform: uppercase;
          letter-spacing: .5pt;
          color: #2865aa;
        }

        h2 {
          font-size: 15pt;
          line-height: 1.3;
          color: #123354;
          margin: 5pt 0 10pt;
        }

        h3 {
          font-size: 10pt;
          color: #123354;
          margin: 0 0 4pt;
        }

        p {
          margin: 0 0 10pt;
        }

        .strategy {
          background: #f6f8fb;
          border-left: 2.5pt solid #2865aa;
          padding: 10pt 12pt;
          margin: 10pt 0;
        }

        .strategy strong {
          color: #123354;
          font-size: 9pt;
        }

        .strategy p {
          margin: 4pt 0 0;
        }

        .note {
          font-size: 8pt;
          color: #667085;
        }

        .source {
          font-size: 8pt;
          color: #667085;
        }

        .report-footer {
          border-top: 1pt solid #dce4ec;
          margin-top: 16pt;
          padding-top: 10pt;
          font-size: 8pt;
          color: #667085;
          break-inside: avoid;
        }

        @media screen {
          body {
            max-width: 210mm;
            padding: 15mm 14mm;
            margin: auto;
          }
        }
      </style>
    </head>

    <body>
      <header class="report-header">
        <div class="identity">
          <img src="${esc(logoUrl)}" alt="ORI Auto Peças">

          <div>
            <div class="brand">ORI Intelligence</div>
            <div class="subtitle">
              Inteligência de negócios · Nexverso
            </div>
          </div>
        </div>

        <div class="document-type">
          BOLETIM EXECUTIVO<br>
          COMPORTAMENTO
        </div>
      </header>

      <h1>Inteligência Comportamental</h1>

      <div class="period">
        Período de referência: ${esc(period)}
      </div>

      <section class="summary">
        <strong>Síntese executiva</strong>
        <p>
          ${readings.map(reading =>
            esc(reading.headline)
          ).join(' · ')}.
        </p>
        <p>
          Análise da utilização do catálogo digital,
          orientada à identificação de oportunidades
          de aprimoramento da experiência e do
          suporte à gestão comercial.
        </p>
      </section>

      ${articles}

      <footer class="report-footer">
        <strong>Notas gerais</strong>

        <p>
          Os indicadores comportamentais representam
          atividades observadas no ambiente digital.
          Não constituem, isoladamente, evidências
          de vendas ou conversões comerciais.
        </p>

        ORI Intelligence | Desenvolvido por Nexverso<br>
        Documento emitido em ${esc(issued)}
      </footer>
    </body>
    </html>
  `);

  printWindow.document.close();

  const openPrint = async () => {
    await Promise.allSettled(
      Array.from(printWindow.document.images)
        .map(img => img.decode())
    );

    if (!printWindow.closed) {
      printWindow.focus();
      printWindow.print();
    }
  };

  if (printWindow.document.readyState === 'complete') {
    void openPrint();
  } else {
    printWindow.addEventListener('load', openPrint, {
      once: true
    });
  }
}

  const summary = [
    readings[0]?.headline,
    readings[1]?.headline,
    readings[3]?.headline
  ].filter(Boolean).join(' · ') + '. ' +
    'O boletim apresenta evidências sobre a utilização ' +
    'do catálogo, oportunidades de aprofundamento ' +
    'analítico e perspectivas para a gestão comercial.';

  function handlePrint() {
    printEditorial({
        title: 'Inteligência Comportamental',
        summary,
        readings,
        window: w,
        source:
        'Google Analytics 4 — relatórios persistidos ' +
        'do escopo do catálogo ORI. ORI · Inteligência comportamental — ' +
        'indicadores de experiência em validação. ' +
        'Os indicadores de utilização digital não ' +
        'representam resultados efetivos de vendas.'
    });
  }

  return (
    <dialog
      ref={ref}
      className="ori-hm-drawer"
      style={{ width: 'min(760px, 96vw)' }}
      aria-label="Boletim de inteligência comportamental"
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header className="ori-hm-drawer-header">
        <div>
            <p>ORI INTELLIGENCE · BOLETIM EXECUTIVO</p>
            <h2>Inteligência Comportamental</h2>
        </div>

        <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12
        }}>

            <button
            type="button"
            className="ori-hm-action"
            onClick={handlePrint}
            >
            Imprimir / PDF
            </button>

            <button
            type="button"
            className="ori-hm-close"
            aria-label="Fechar boletim"
            onClick={onClose}
            >
            ×
            </button>

        </div>
        </header>

      <div style={{ padding: '20px 0', lineHeight: 1.7 }}>
        <p className="ori-hm-label">
          {from && to
            ? `${dateLabel(String(from).slice(0,10))} a ${dateLabel(String(to).slice(0,10))}`
            : 'Período selecionado no painel'}
        </p>

        <p style={{ color: '#526174', fontSize: 13 }}>
          Análise executiva da utilização do catálogo digital,
          com interpretação dos indicadores e suas implicações
          para a gestão comercial.
        </p>

        {readings.map((reading, i) => (
          <article
            key={reading.title}
            style={{
              padding: '24px 0',
              borderTop: '1px solid #e0e6ee'
            }}
          >
            <div style={{
              color: '#2865aa',
              fontSize: 11,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '.5px'
            }}>
              {String(i + 1).padStart(2, '0')} · {reading.title}
            </div>

            <h2 style={{
              fontSize: 22,
              color: '#123354',
              margin: '8px 0 18px'
            }}>
              {reading.headline}
            </h2>

            <h3 style={{ fontSize: 14 }}>
              Interpretação
            </h3>

            <p style={{ fontSize: 13 }}>
              {reading.body}
            </p>

            <div style={{
              padding: '12px 16px',
              background: '#f6f8fb',
              borderLeft: '3px solid #2865aa',
              borderRadius: 4
            }}>
              <strong style={{ fontSize: 12 }}>
                Perspectiva estratégica
              </strong>

              <p style={{
                fontSize: 13,
                margin: '6px 0 0'
              }}>
                {reading.insight}
              </p>
            </div>

            {reading.limitation && (
                <p style={{
                    margin: '14px 0 0',
                    fontSize: 11,
                    lineHeight: 1.6,
                    color: '#667085'
                }}>
                    <strong>Nota metodológica: </strong>
                    {reading.limitation}
                </p>
            )}

            <footer className="ori-hm-footer">
              {reading.title === 'Experiência digital'
                ? 'ORI · Inteligência comportamental · Escopo em validação'
                : 'ORI · Inteligência de navegação · Catálogo ORI · Dados persistidos'}
            </footer>
          </article>
        ))}
      </div>
    </dialog>
  );
}

function ExecutiveReadings({ events, data }) {
  const [open, setOpen] = useState(false);

  const hours = buildHours(data);

  const peak = hours.length
    ? hours.reduce((a, b) =>
        b.events > a.events ? b : a
      )
    : null;

  const total = eventValue(events, 'total');
const searches = eventValue(events, 'search');
const filters = eventValue(events, 'catalog_filter_applied');
const pdfs = eventValue(events, 'pdf_ready');
const requested = eventValue(events, 'pdf_requested');

const share = value =>
  Number.isFinite(value) &&
  Number.isFinite(total) &&
  total > 0
    ? `${(100 * value / total).toLocaleString('pt-BR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
    })}%`
    : null;

const headline = (value, label) =>
  Number.isFinite(value)
    ? `${fmt(value)} ${label}`
    : 'Indicador indisponível';

const readings = [
  {
    title: 'Intensidade das interações',

    headline: headline(total, 'interações registradas'),

    body: Number.isFinite(total) && total > 0
      ? `O catálogo registrou ${fmt(total)} interações no período, demonstrando utilização efetiva dos seus recursos digitais. O volume reúne diferentes atividades, desde a consulta de produtos até a geração de documentos.`
      : 'Ainda não há atividade positiva mensurada que permita caracterizar a intensidade de utilização.',

    insight: 'A evolução das interações poderá revelar o grau de incorporação do catálogo à rotina de clientes e representantes. A análise conjunta com audiência, recorrência e geração de documentos permitirá distinguir expansão do alcance de maior intensidade de utilização.',

    limitation: 'Eventos não representam visitantes únicos, sessões ou vendas realizadas.'
  },

  {
    title: 'Comportamento de pesquisa',

    headline: headline(searches, 'pesquisas realizadas'),

    body: share(searches)
      ? `As pesquisas correspondem a ${share(searches)} das interações registradas. Essa participação dimensiona a utilização da busca como recurso de localização de informações e produtos.`
      : 'A participação das pesquisas no conjunto das interações ainda não pode ser determinada.',

    insight: 'A pesquisa pode constituir uma fonte de inteligência sobre a demanda do mercado. A futura identificação dos termos pesquisados, referências solicitadas e buscas sem resultados poderá revelar lacunas de cadastro, dificuldades de localização e oportunidades de adequação do portfólio.',

    limitation: 'O volume de pesquisas não identifica, isoladamente, os produtos procurados nem a intenção de compra.'
  },

  {
    title: 'Refinamento da navegação',

    headline: headline(filters, 'filtros aplicados'),

    body: share(filters)
      ? `A aplicação de filtros representa ${share(filters)} das interações observadas. Esse indicador dimensiona o uso dos mecanismos de segmentação e refinamento da consulta ao catálogo.`
      : 'Ainda não é possível dimensionar a participação dos filtros na utilização do catálogo.',

    insight: 'O detalhamento futuro dos filtros utilizados poderá orientar a organização das categorias, marcas, linhas e aplicações. A identificação dos critérios mais relevantes para os usuários permitirá aproximar a estrutura do catálogo da forma como o mercado procura os produtos ORI.',

    limitation: 'A contagem de aplicações não demonstra quais filtros foram selecionados nem sua efetividade.'
  },

  {
    title: 'Geração de documentos',

    headline: headline(pdfs, 'PDFs gerados'),

    body: Number.isFinite(pdfs) && Number.isFinite(requested)
      ? `Foram registradas ${fmt(requested)} solicitações e ${fmt(pdfs)} conclusões de geração de PDF. Esses indicadores demonstram a utilização dos recursos documentais do catálogo, quando há ocorrências positivas.`
      : 'A utilização dos recursos documentais ainda não pode ser caracterizada integralmente.',

    insight: 'A geração de documentos amplia a função do catálogo para além da consulta online. O acompanhamento de sua utilização por clientes e representantes poderá ajudar a compreender sua contribuição para apresentações de produtos, atendimento comercial e preparação de propostas.',

    limitation: 'Solicitações e conclusões são eventos agregados. Não permitem calcular uma taxa de conversão individual nem comprovar vendas.'
  },

  {
    title: 'Horário de maior atividade',

    headline: peak && peak.events > 0
      ? `${peak.hour} concentra ${fmt(peak.events)} eventos`
      : 'Horário ainda indisponível',

    body: peak && peak.events > 0
      ? `O horário de ${peak.hour} apresentou o maior volume acumulado de atividade, com ${fmt(peak.events)} eventos registrados. A distribuição horária permite observar os períodos de maior utilização do ambiente digital.`
      : 'Ainda não há evidências suficientes para identificar um horário de concentração de atividade.',

    insight: 'A confirmação de padrões horários recorrentes poderá subsidiar o planejamento de suporte, disponibilidade operacional, manutenção e futuras iniciativas de comunicação comercial, reduzindo intervenções nos períodos de maior utilização.',

    limitation: 'Distribuição acumulada no fuso de São Paulo. O horário líder de um período não estabelece, isoladamente, um padrão recorrente.'
  },

  {
    title: 'Experiência digital',

    headline: 'Fricção em processo de validação',

    body: 'A análise da experiência digital permitirá identificar obstáculos durante a navegação, incluindo cliques repetitivos, interações sem resposta, retornos rápidos e falhas técnicas.',

    insight: 'A identificação dos pontos de fricção poderá orientar investimentos em usabilidade, priorizando correções com potencial de reduzir dificuldades na localização de produtos e na execução de tarefas comerciais. A melhoria contínua do catálogo deverá ser orientada por evidências de utilização.',

    limitation: 'Os indicadores dependem da homologação do escopo exclusivo do catálogo no ORI · Inteligência comportamental. O mapa comportamental histórico possui período independente.'
  }
];

  return (
    <section className="ori-bh-card ori-bh-editorial">

        <header
        className="ori-bh-card-head"
        style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 16
        }}
        >
        <div>
            <h3>Leituras Executivas</h3>
            <p>Interpretação dos indicadores comportamentais</p>
        </div>

        <button
            type="button"
            className="ori-hm-action"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
        >
            Ler boletim completo →
        </button>
        </header>

        <div className="ori-bh-readings">
        {readings.map(reading => (
            <div
            key={reading.title}
            className="ori-bh-reading"
            style={{ cursor: 'default' }}
            >
            <span>{reading.title}</span>
            <strong>{reading.headline}</strong>
            </div>
        ))}
        </div>

        {open && (
        <EditorialDrawer
            readings={readings}
            data={data}
            onClose={() => setOpen(false)}
        />
        )}

    </section>
    );
}

export default function BehaviorAnalytics({ data }) {
  const current = buildEvents(
    getReport(data, 'catalog_events')
  );

  const previous = buildEvents(
    getReport(data, 'catalog_events', 'previous')
  );

  return (
    <div className="dig05-behavior">
      <BehaviorKPIs
        current={current}
        previous={previous}
      />

      <CatalogHeatmap />

      <div className="ori-bh-middle">
        <BehaviorTrend data={data} />
        <UsageIntensity data={data} />
      </div>

      <div className="ori-bh-bottom">
        <InteractionRanking events={current} data={data} />
        <NavigationRanking data={data} />
        <UserExperience />
      </div>

      <ExecutiveReadings
        events={current}
        data={data}
      />
    </div>
  );
}
