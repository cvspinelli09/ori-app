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
import { WorldMap, countryName } from './WorldMap.jsx';

import { Territory } from './cards.jsx';
import './audience.css';

const fmt = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 1
});

const measured = Number.isFinite;

const number = v =>
  measured(v) ? fmt.format(v) : '—';

function duration(v) {
  if (!measured(v)) return '—';

  const seconds = Math.round(v);

  return Math.floor(seconds / 60) + ':' +
    String(seconds % 60).padStart(2, '0');
}

const metrics = [
  ['visitors', 'Visitantes únicos'],
  ['newUsers', 'Novos usuários'],
  ['returning', 'Usuários recorrentes'],
  ['sessions', 'Sessões'],
  ['engagement', 'Taxa de engajamento'],
  ['avgTime', 'Engajamento médio / sessão'],
  ['pagesPerSession', 'Páginas por sessão'],
  ['engagedSessions', 'Sessões engajadas']
];

function formatMetric(key, value) {
  if (!measured(value)) return '—';
  if (key === 'avgTime') return duration(value);

  return number(value) +
    (key === 'engagement' ? '%' : '');
}

function AudienceKpis({ data }) {
  const current = data.audience?.current ?? {};
  const previous = data.audience?.previous ?? {};

  return (
    <div className="dig05-kpi-grid">
      {metrics.map(([key, label]) => {
        const v = current[key];
        const p = previous[key];

        const change =
          measured(v) && measured(p)
            ? key === 'engagement'
              ? v - p
              : p > 0
                ? 100 * (v - p) / p
                : null
            : null;

        return (
          <article
            key={key}
            className="dig05-card dig05-kpi"
          >
            <div className="dig05-kpi-head">
              <span title="Fonte: ORI · Inteligência de navegação — Catálogo ORI">
                {label}
              </span>
            </div>

            <div className="dig05-value-row">
              <strong className="dig05-value">
                {formatMetric(key, v)}
              </strong>
            </div>

            <div className="dig05-kpi-foot">
              {measured(change) ? (
                <>
                  <span className={
                    change > 0 ? 'dig05-up' :
                    change < 0 ? 'dig05-down' : ''
                  }>
                    {change > 0 ? '+' : ''}
                    {number(change)}
                    {key === 'engagement' ? ' p.p.' : '%'}
                  </span>
                  <span>vs. período anterior</span>
                </>
              ) : (
                measured(v)
                  ? 'Comparação indisponível'
                  : 'Sem observação'
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

const trendLenses = {
  'Alcance': [
    ['visitors', 'Visitantes', '#3275b5'],
    ['newUsers', 'Novos usuários', '#0f766e']
  ],
  'Sessões': [
    ['sessions', 'Sessões', '#3275b5']
  ],
  'Engajamento': [
    ['engagement', 'Engajamento (%)', '#0f766e']
  ],
  'Tempo': [
    ['avgTime', 'Segundos por sessão', '#3275b5']
  ],
  'Navegação': [
    ['pagesPerSession', 'Páginas por sessão', '#3275b5']
  ]
};

function AudienceTrend({ data }) {
  const [lens, setLens] = useState('Alcance');

  const spec = trendLenses[lens];
  const series = data.series ?? [];

  const observed = series.filter(
    r => spec.some(([key]) => measured(r[key]))
  );

  const chart = observed.length
    ? series.slice(
        series.indexOf(observed[0]),
        series.indexOf(observed.at(-1)) + 1
      )
    : [];

  return (
    <article className="dig05-card dig05-trend">
      <div className="dig05-card-head">
        <h2>Evolução da audiência</h2>
        <span className="dig05-muted">
          ORI · Inteligência de navegação · {observed.length}/{series.length} dias
        </span>
      </div>

      <div className="dig05-lenses">
        {Object.keys(trendLenses).map(l => (
          <button
            key={l}
            type="button"
            className={lens === l ? 'active' : ''}
            aria-pressed={lens === l}
            onClick={() => setLens(l)}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="aud-legend">
        {spec.map(([key, label, color]) => (
          <span key={key}>
            <i style={{ background: color }}/>
            {label}
          </span>
        ))}
      </div>

      <div className="aud-chart">
        {chart.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chart}
              margin={{ top: 8, right: 12, bottom: 5, left: 0 }}
            >
              <CartesianGrid
                stroke="#e5eaf0"
                strokeDasharray="3 3"
                vertical={false}
              />

              <XAxis
                dataKey="date"
                tick={{ fontSize: 10 }}
                tickFormatter={v =>
                  v.slice(8,10) + '.' +
                  v.slice(5,7) + '.' +
                  v.slice(2,4)
                }
              />

              <YAxis
                width={34}
                tick={{ fontSize: 10 }}
                domain={
                  lens === 'Engajamento'
                    ? [0, 100]
                    : [0, 'auto']
                }
              />

              <Tooltip
                formatter={(value, name) => [
                  number(value), name
                ]}
              />

              {spec.map(([key, label, color]) => (
                <Line
                  key={key}
                  dataKey={key}
                  name={label}
                  stroke={color}
                  strokeWidth={2}
                  type="linear"
                  connectNulls={false}
                  dot={false}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="aud-empty">
            Sem observação no período
          </div>
        )}
      </div>
    </article>
  );
}

const translations = {
  'Direct': 'Acesso direto',
  'Organic Search': 'Busca orgânica',
  'Organic Social': 'Redes sociais',
  'Referral': 'Referências',
  'Paid Search': 'Busca paga',
  'Paid Social': 'Redes sociais pagas',
  'Unassigned': 'Não classificado',
  'Email': 'E-mail',
  'desktop': 'Computador',
  'mobile': 'Celular',
  'tablet': 'Tablet',
  'new': 'Novos',
  'returning': 'Recorrentes',
  'Brazil': 'Brasil',
  'United States': 'Estados Unidos',
  '(not set)': 'Não identificado'
};

const translate = name =>
  translations[name] ?? name;

function Ranking({ rows = [], limit = 7 }) {
  const rank = rows.slice(0, limit);
  const max = Math.max(1, ...rank.map(r => r.value));

  return rank.length ? (
    <div className="aud-ranking">
      {rank.map(r => (
        <div className="aud-rank-row" key={r.name}>
          <span title={translate(r.name)}>
            {translate(r.name)}
          </span>

          <span className="dig05-bar">
            <i style={{
              width: `${100 * r.value / max}%`
            }}/>
          </span>

          <b>{number(r.value)}</b>
        </div>
      ))}
    </div>
  ) : (
    <div className="aud-empty">
      Sem observação
    </div>
  );
}

function Geography({ data }) {
  const [scope, setScope] = useState('Mundo');
  const [metric, setMetric] = useState('sessions');
  const [page, setPage] = useState(0);

  const profile =
    data.audience?.profile?.current ?? {};

  const rows = metric === 'sessions'
    ? profile.countries ?? []
    : profile.countriesUsers ?? [];

  const pages = Math.max(
    1, Math.ceil(rows.length / 7)
  );

  const currentPage = Math.min(page, pages - 1);

  if (scope === 'Brasil') {
    return (
      <div className="aud-geo-wrapper">
        <Territory data={data}/>
        <button
          type="button"
          className="aud-world-return"
          onClick={() => setScope('Mundo')}
        >
          ← Mundo
        </button>
      </div>
    );
  }

  return (
    <article className="dig05-card dig05-geo">
      <div className="dig05-card-head">
        <h2>Distribuição geográfica</h2>
        <button
          type="button"
          className="aud-link"
          onClick={() => setScope('Brasil')}
        >
          Brasil →
        </button>
      </div>

      <div className="aud-geography">

        <div className="dig05-lenses aud-vertical">
          {[
            ['visitors', 'Usuários'],
            ['sessions', 'Sessões']
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={metric === key ? 'active' : ''}
              onClick={() => {
                setMetric(key);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <WorldMap
            rows={rows}
            onBrazil={() => setScope('Brasil')}
        />

        <div className="aud-country-list">
          <strong>Principais países</strong>

          <Ranking
            rows={rows.slice(
                currentPage * 7,
                currentPage * 7 + 7
            ).map(r => ({
                ...r,
                name: countryName(r.code, r.name)
            }))}
          />

          {pages > 1 && (
            <div className="aud-pagination">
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
      </div>
    </article>
  );
}

function Acquisition({ data }) {
  const rows =
    data.audience?.profile?.current?.acquisition ?? [];

  return (
    <article className="dig05-card dig05-rank-card">
      <div className="dig05-card-head">
        <h2>Origem da audiência</h2>
        <span className="dig05-muted">Sessões</span>
      </div>

      <Ranking rows={rows}/>
    </article>
  );
}

function Profile({ data }) {
  const [lens, setLens] = useState('Dispositivos');

  const profile =
    data.audience?.profile?.current ?? {};

  return (
    <article className="dig05-card dig05-rank-card">
      <div className="dig05-card-head">
        <h2>Perfil da audiência</h2>
        <span className="dig05-muted">
          {lens === 'Dispositivos'
            ? 'Sessões' : 'Usuários ativos'}
        </span>
      </div>

      <div className="dig05-lenses small">
        {['Dispositivos', 'Recorrência'].map(l => (
          <button
            key={l}
            type="button"
            className={lens === l ? 'active' : ''}
            onClick={() => setLens(l)}
          >
            {l}
          </button>
        ))}
      </div>

      <Ranking rows={
        lens === 'Dispositivos'
          ? profile.devices
          : profile.recurrence
      }/>

      {lens === 'Recorrência' && (
        <p className="aud-note">
          Novos e recorrentes podem se sobrepor.
        </p>
      )}
    </article>
  );
}

function AudienceEditorial({ data }) {
  const [open, setOpen] = useState(false);

  const c = data.audience?.current ?? {};
  const p = data.audience?.profile?.current ?? {};

  const stories = [];

  if (measured(c.visitors)) {
    stories.push([
      'Alcance',
      number(c.visitors) + ' visitantes únicos'
    ]);
  }

  if (measured(c.newUsers)) {
    stories.push([
      'Aquisição',
      number(c.newUsers) + ' novos usuários'
    ]);
  }

  if (measured(c.returning)) {
    stories.push([
      'Recorrência',
      number(c.returning) + ' usuários recorrentes ativos'
    ]);
  }

  if (measured(c.engagement)) {
    stories.push([
      'Engajamento',
      number(c.engagement) + '% de sessões engajadas'
    ]);
  }

  if (p.countries?.length) {
    stories.push([
      'Território',
      number(p.countries.filter(
        r => r.value > 0 &&
        r.name !== '(not set)'
      ).length) + ' países com sessões observadas'
    ]);
  }

  if (p.devices?.length) {
    const first = p.devices[0];

    stories.push([
      'Dispositivos',
      translate(first.name) + ' lidera com ' +
      number(first.value) + ' sessões'
    ]);
  }

  return (
    <article className="dig05-card aud-editorial">
      <div className="dig05-card-head">
        <h2>Leituras Executivas</h2>
        <span className="dig05-muted">Boletim</span>
      </div>

      <div className="dig05-headlines">
        {stories.map(([label, title]) => (
          <div className="aud-story" key={label}>
            <small>{label}</small>
            <strong>{title}</strong>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="aud-link aud-editorial-link"
        disabled={!stories.length}
        onClick={() => setOpen(true)}
      >
        Ler boletim completo →
      </button>

      {open && (
        <div className="aud-overlay">
          <section
            className="aud-dialog"
            role="dialog"
            aria-label="Boletim de audiência"
          >
            <div className="dig05-card-head">
              <h2>Boletim de audiência</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
              >
                Fechar
              </button>
            </div>

            {stories.map(([label, title]) => (
              <div className="aud-dialog-story" key={label}>
                <small>{label}</small>
                <h3>{title}</h3>
              </div>
            ))}

            <p className="aud-note">
              Fonte: ORI · Inteligência de navegação. Indicadores do catálogo ORI,
              referentes ao período selecionado.
            </p>
          </section>
        </div>
      )}
    </article>
  );
}

export function Audience({ data }) {
  return (
    <div className="dig05-audience">
      <AudienceKpis data={data}/>

      <div className="dig05-mid">
        <AudienceTrend data={data}/>
        <Geography data={data}/>
      </div>

      <div className="dig05-bottom">
        <Acquisition data={data}/>
        <Profile data={data}/>
        <AudienceEditorial data={data}/>
      </div>
    </div>
  );
}