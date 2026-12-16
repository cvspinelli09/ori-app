import React,{useEffect,useRef,useState} from 'react';
import {ResponsiveContainer,LineChart,Line,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts';
import {UFS,PERIODS} from './config.mjs';
import brazilGeoRaw from './brasil-ufs.geojson?raw';
const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const fmtDate = value => {
  if (typeof value !== 'string') return value;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (!match) return value;

  const [, year, month, day] = match;

  return `${day}.${month}.${year.slice(-2)}`;
};
const lenses = [
  {
    name: 'Audiência',
    series: [
      ['visitors', 'Usuários', '#2f6db5'],
      ['sessions', 'Sessões', '#008578']
    ],
    unit: '',
    integer: true
  },
  {
    name: 'Engajamento',
    series: [
      ['engagement', 'Taxa de engajamento', '#2f6db5']
    ],
    unit: '%',
    domain: [0, 100]
  },
  {
    name: 'Tempo',
    series: [
      ['avgTime', 'Tempo médio de engajamento', '#2f6db5']
    ],
    unit: ' s'
  },
  {
    name: 'Navegação',
    series: [
      ['pagesPerSession', 'Páginas por sessão', '#2f6db5']
    ],
    unit: ''
  },
  {
    name: 'Recorrência',
    series: [
      ['newUsers', 'Novos usuários', '#2f6db5'],
      ['returning', 'Recorrentes', '#008578']
    ],
    unit: '',
    integer: true
  }
    ,{
    name: 'Comercial',
    series: [
      ['activeClients', 'Clientes ativos', '#2563eb'],
      ['selections', 'Seleções salvas', '#0f766e'],
      ['leads', 'Leads gerados', '#c2410c']
    ],
    unit: '',
    integer: true
  }
];

const empty = (
  <div className="dig05-empty">
    Sem dados disponíveis
  </div>
);

export function Trend({ data }) {
  const [lens, setLens] = useState(0);
  const [hidden, setHidden] = useState([]);

  const spec = lenses[lens];
  const commercial = spec.name === 'Comercial';

  const series = commercial
    ? data.commercialSeries ?? []
    : data.series ?? [];

  const available = spec.series.filter(([key]) =>
    series.some(p => Number.isFinite(p[key]))
  );

  const active = available.filter(([key]) =>
    !hidden.includes(key)
  );

  const observed = series.filter(p =>
    active.some(([key]) =>
      Number.isFinite(p[key])
    )
  );

  const first = observed[0]?.date;
  const last = observed.at(-1)?.date;

  const chartData = first && last
    ? series.filter(p =>
        p.date >= first && p.date <= last
      )
    : [];

  const coverageLabel = observed.length
    ? `${observed.length} de ${series.length} dias observados`
    : 'Sem observações';

  return (
    <article className="dig05-card dig05-trend">

      <div className="dig05-card-head">
        <h2>Evolução digital</h2>

        <span
          className="dig05-muted"
          title={coverageLabel}
        >
          {commercial ? 'ORI' : 'ORI · Inteligência de navegação'} · {observed.length}/{series.length} dias
        </span>
      </div>

      <div
        className="dig05-lenses"
        aria-label="Indicador temporal"
      >
        {lenses.map((l, i) => (
          <button
            type="button"
            className={lens === i ? 'active' : ''}
            key={l.name}
            aria-pressed={lens === i}
            onClick={() => {
              setLens(i);
              setHidden([]);
            }}
          >
            {l.name}
          </button>
        ))}
      </div>

      <div className="dig05-chart-controls">

        {spec.series.map(([key, name, color]) => {
          const enabled = available.some(
            ([k]) => k === key
          );

          return (
            <label
              key={key}
              title={enabled
                ? name
                : 'Série diária ainda não disponível'}
              style={{
                opacity: enabled ? 1 : 0.45
              }}
            >
              <input
                type="checkbox"
                style={{ accentColor: color }}
                disabled={!enabled}
                checked={
                  enabled && !hidden.includes(key)
                }
                onChange={e =>
                  setHidden(h =>
                    e.target.checked
                      ? h.filter(k => k !== key)
                      : [...h, key]
                  )
                }
              />

              {name}
            </label>
          );
        })}

      </div>

      <div className="dig05-chart">

        {active.length && chartData.length ? (

          <ResponsiveContainer
            width="100%"
            height="100%"
          >
            <LineChart
              data={chartData}
              margin={{
                top: 12,
                right: 16,
                bottom: 0,
                left: 0
              }}
            >

              <CartesianGrid
                stroke="#e5eaf0"
                vertical={false}
                strokeDasharray="3 3"
              />

              <XAxis
                dataKey="date"
                tickFormatter={fmtDate}
                tick={{
                  fontSize: 11,
                  fill: '#667588'
                }}
                tickLine={false}
                minTickGap={18}
              />

              <YAxis
                domain={spec.domain || [0, 'auto']}
                allowDecimals={!spec.integer}
                tick={{
                  fontSize: 11,
                  fill: '#667588'
                }}
                width={48}
                tickFormatter={v =>
                  fmt.format(v) + spec.unit
                }
                axisLine={false}
                tickLine={false}
              />

              <Tooltip
                labelFormatter={fmtDate}
                formatter={v =>
                  Number.isFinite(v)
                    ? fmt.format(v) + spec.unit
                    : 'Sem observação'
                }
              />

              {active.map(([key, name, color]) => (
                <Line
                  key={key}
                  dataKey={key}
                  name={name}
                  stroke={color}
                  type="linear"
                  strokeWidth={2.3}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}

            </LineChart>
          </ResponsiveContainer>

        ) : (

          <div className="dig05-empty">
            {available.length
              ? 'Selecione uma série'
              : 'Sem observações para este indicador'}
          </div>

        )}

      </div>
    </article>
  );
}
const IBGE_UFS = {
  11:'RO',12:'AC',13:'AM',14:'RR',
  15:'PA',16:'AP',17:'TO',21:'MA',
  22:'PI',23:'CE',24:'RN',25:'PB',
  26:'PE',27:'AL',28:'SE',29:'BA',
  31:'MG',32:'ES',33:'RJ',35:'SP',
  41:'PR',42:'SC',43:'RS',50:'MS',
  51:'MT',52:'GO',53:'DF'
};

const brazilGeo = JSON.parse(brazilGeoRaw);

function projectPoint([lon, lat]) {
  return [
    (lon + 74) * 8.5,
    (6 - lat) * 9
  ];
}

function geometryPath(geometry) {
  const polygons =
    geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : [];

  return polygons.map(polygon =>
    polygon.map(ring =>
      ring.map((point, i) => {
        const [x, y] = projectPoint(point);

        return `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
      }).join(' ') + ' Z'
    ).join(' ')
  ).join(' ');
}

const brazilPaths = brazilGeo.features.map(f => ({
  code: IBGE_UFS[f.properties.codarea],
  path: geometryPath(f.geometry)
})).filter(f => f.code);

export function Territory({ data }) {
  const [metric, setMetric] = useState('visitors');
  const [uf, setUf] = useState(null);

  const territory = data.territory ?? [];

  const values = new Map(
    territory.map(x => [x.name, x[metric]])
  );

  const max = Math.max(
    1,
    ...[...values.values()].filter(Number.isFinite)
  );

  const rank = (
    uf ? data.cities?.[uf] ?? [] : territory
  )
    .filter(r => Number.isFinite(r[metric]))
    .slice()
    .sort((a, b) =>
      b[metric] - a[metric] ||
      a.name.localeCompare(b.name, 'pt-BR')
    )
    .slice(0, uf ? undefined : 7);

  const ufName = code =>
    UFS.find(x => x[0] === code)?.[1] ?? code;

  return (
    <article className="dig05-card dig05-geo">

      <div className="dig05-card-head">
        <h2>Distribuição territorial</h2>

        {uf ? (
          <button
            type="button"
            className="dig05-text-button"
            onClick={() => setUf(null)}
          >
            ← Brasil
          </button>
        ) : (
          <span className="dig05-muted">
            Selecione uma UF
          </span>
        )}
      </div>

      <div className="dig05-geo-body real-map">

        <div className="dig05-lenses dig05-geo-lenses">
          {[
            ['visitors', 'Usuários'],
            ['sessions', 'Sessões']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={metric === id ? 'active' : ''}
              aria-pressed={metric === id}
              onClick={() => setMetric(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="dig05-map-zone">

          <svg
            className="dig05-brazil-map"
            viewBox="-8 -8 355 382"
            aria-label="Mapa do Brasil por UF"
          >
            {brazilPaths.map(({code, path}) => {
              const v = values.get(code);
              const measured = Number.isFinite(v);

              const intensity = measured
                ? Math.max(.14, v / max)
                : 0;

              const label = ufName(code) + ': ' +
                (measured
                  ? fmt.format(v)
                  : 'Sem observação');

              return (
                <path
                  key={code}
                  d={path}
                  fillRule="evenodd"
                  fill={measured
                    ? `rgba(36,104,180,${intensity})`
                    : '#e8edf2'}
                  stroke={uf === code
                    ? '#102e52'
                    : '#ffffff'}
                  strokeWidth={uf === code ? 2 : 1}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={uf === code}
                  onClick={() =>
                    setUf(uf === code ? null : code)
                  }
                  onKeyDown={e => {
                    if (
                      e.key === 'Enter' ||
                      e.key === ' '
                    ) {
                      e.preventDefault();
                      setUf(uf === code ? null : code);
                    }
                  }}
                >
                  <title>{label}</title>
                </path>
              );
            })}
          </svg>

          <div className="dig05-map-caption">
            Malha territorial · IBGE
          </div>

        </div>

        <div className="dig05-geo-rank">

          <strong>
            {uf ? ufName(uf) : 'Principais UFs'}
          </strong>

          {rank.length ? rank.map(r => (
            <button
              key={r.id ?? r.name}
              type="button"
              className="dig05-rank-row"
              disabled={!!uf}
              onClick={() => setUf(r.name)}
            >
              <span title={r.label ?? r.name}>
                {r.name}
              </span>

              <span className="dig05-bar">
                <i style={{
                  width: `${100 * r[metric] /
                    Math.max(1, rank[0][metric])}%`
                }}/>
              </span>

              <b>{fmt.format(r[metric])}</b>
            </button>
          )) : (
            <p className="dig05-muted">
              Sem observação
            </p>
          )}

        </div>

      </div>

    </article>
  );
}
export function Products({ data }) {
  const [lens, setLens] = useState('Produtos');

  const rankingKeys = {
    Produtos: 'products',
    Marcas: 'brands',
    Categorias: 'categories',
    Linhas: 'lines'
  };

  const isProduct = lens === 'Produtos';

  const rank = (
    data.ranking?.[rankingKeys[lens]] ?? []
  )
    .filter(r =>
      Number.isFinite(r.views) && r.views > 0
    )
    .slice(0, 5);

  const maxViews = Math.max(
    1,
    ...rank.map(r => r.views)
  );

  return (
    <article className="dig05-card dig05-rank-card">

      <div className="dig05-card-head">
        <h2>Produtos em destaque</h2>
        <span className="dig05-muted">
          Visualizações
        </span>
      </div>

      <div className="dig05-lenses small">
        {Object.keys(rankingKeys).map(l => (
          <button
            key={l}
            className={lens === l ? 'active' : ''}
            type="button"
            aria-pressed={lens === l}
            onClick={() => setLens(l)}
          >
            {l}
          </button>
        ))}
      </div>

      {rank.length ? (
        <div className="dig05-list">

          {rank.map(r => (
            <div
              className={
                'dig05-product-row' +
                (isProduct ? ' with-image' : '')
              }
              key={r.id ?? r.name}
            >

              <div className="dig05-product-info">

                {isProduct && (
                  <div className="dig05-product-thumb">

                    {r.image && (
                      <img
                        key={r.image}
                        src={r.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={e => {
                          e.currentTarget.style.display =
                            'none';
                        }}
                      />
                    )}

                  </div>
                )}

                <div
                  className="dig05-product-label"
                  title={isProduct
                    ? `${r.code ?? r.name} — ${r.description ?? ''}`
                    : r.name}
                >

                  <strong>
                    {isProduct
                      ? r.code ?? r.name
                      : r.name}
                  </strong>

                  {isProduct && r.description && (
                    <small>{r.description}</small>
                  )}

                </div>
              </div>

              <span className="dig05-bar">
                <i style={{
                  width: `${100 * r.views / maxViews}%`
                }}/>
              </span>

              <b>{fmt.format(r.views)}</b>

            </div>
          ))}

        </div>
      ) : empty}

    </article>
  );
}


export function Representatives({ data }) {
  return (
    <article className="dig05-card dig05-rank-card">
      <div className="dig05-card-head">
        <h2>Atividade por representante</h2>
        <span className="dig05-muted">ORI</span>
      </div>

      {data.representatives.length ? (
        <table className="dig05-reps">
          <thead>
            <tr>
              <th>Representante</th>
              <th>Seleções</th>
              <th>Catálogos</th>
              <th>PDFs prontos</th>
            </tr>
          </thead>

          <tbody>
            {data.representatives.slice(0, 8).map(r => (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{r.selections}</td>

                <td title="Montagens de catálogo atribuídas">
                  {r.leads ?? '—'}
                </td>

                <td title="Aguardando homologação do PDF pronto">
                  {r.pdfs ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

      ) : data.repStatus === 'measured' ? (
        <div className="dig05-empty">
          {Number.isFinite(data.current.repCatalogs)
            ? 'Nenhuma seleção ou catálogo atribuído no período'
            : 'Nenhuma seleção atualizada; catálogos indisponíveis'}
        </div>

      ) : (
        <div className="dig05-empty">
          — Leitura administrativa pendente
        </div>
      )}
    </article>
  );
}
export function Editorial({ data, period }) {
  const dialog = useRef(null);
  const trigger = useRef(null);

  const c = data.current;
  const previous = data.previous;

  const label = PERIODS.find(
    item => item[0] === period
  )?.[1];

  const stories = [];

  // --------------------------------------------------
  // LE01 — Atividade digital
  // --------------------------------------------------

  if (Number.isFinite(c.catalogs)) {
    stories.push({
      label: 'Atividade digital',

      title:
        fmt.format(c.catalogs) +
        ' catálogos montados',

      body:
        'Registros operacionais de montagem de catálogos ' +
        'no período selecionado. Fonte: tabela leads, ' +
        'com origem catalogo_pdf. Esses registros não ' +
        'equivalem necessariamente a PDFs prontos, ' +
        'impressões ou vendas realizadas.',
    });
  }

  // --------------------------------------------------
  // LE02 — Participação dos representantes
  // --------------------------------------------------

  if (
    Number.isFinite(c.repCatalogs) &&
    Number.isFinite(c.catalogs) &&
    c.catalogs > 0
  ) {
    const share =
      (100 * c.repCatalogs) / c.catalogs;

    const previousShare =
      Number.isFinite(previous.repCatalogs) &&
      previous.catalogs > 0
        ? (100 * previous.repCatalogs) / previous.catalogs
        : null;

    const growth =
      Number.isFinite(previous.repCatalogs) &&
      previous.repCatalogs > 0
        ? (
            (c.repCatalogs - previous.repCatalogs) /
            previous.repCatalogs
          ) * 100
        : null;

    let title =
      fmt.format(c.repCatalogs) +
      ' catálogos atribuídos a representantes';

    if (growth !== null && growth > 0) {
      title =
        'Catálogos via representantes crescem ' +
        fmt.format(growth) +
        '%';
    } else if (growth !== null && growth < 0) {
      title =
        'Catálogos via representantes recuam ' +
        fmt.format(Math.abs(growth)) +
        '%';
    }

    let body = '';

    if (Number.isFinite(previous.repCatalogs)) {
      body +=
        'No período anterior foram registrados ' +
        fmt.format(previous.repCatalogs) +
        ' catálogos atribuídos a representantes. ';
    }

    body +=
      'No período atual são ' +
      fmt.format(c.repCatalogs) +
      ', correspondentes a ' +
      fmt.format(share) +
      '% do total de montagens registradas. ';

    if (previousShare !== null) {
      body +=
        'A participação no período anterior era de ' +
        fmt.format(previousShare) +
        '%. ';
    }

    body +=
      'Fonte: registros operacionais de catálogo ' +
      'com representante atribuído.';

    stories.push({
      label: 'Canal comercial',
      title,
      body,
    });
  }

  // --------------------------------------------------
  // LE03 — Adoção pelos representantes
  // --------------------------------------------------

  if (
    Number.isFinite(c.reps) &&
    Number.isFinite(data.repEnabled)
  ) {
    const adoption =
      data.repEnabled > 0
        ? (100 * c.reps) / data.repEnabled
        : null;

    stories.push({
      label: 'Adoção',

      title:
        fmt.format(c.reps) +
        ' de ' +
        fmt.format(data.repEnabled) +
        ' representantes atualizaram seleções',

      body:
        'Representantes habilitados com pelo menos uma ' +
        'seleção cuja última atualização ocorreu no período. ' +
        (adoption !== null
          ? 'Isso representa ' +
            fmt.format(adoption) +
            '% da base habilitada. '
          : '') +
        'Fonte: catalogo_selecoes e profiles. ' +
        'O indicador não representa a totalidade dos acessos, ' +
        'pois o histórico de atividades ainda não está ' +
        'integralmente instrumentado.',
    });
  }

  // LE04 — Engajamento

if (Number.isFinite(c.engagement)) {
  stories.push({
    label: 'Engajamento',
    title:
      fmt.format(c.engagement) +
      '% das sessões foram engajadas',
    body:
      'Taxa de engajamento observada no catálogo ' +
      'durante o período selecionado. Fonte: ORI · Inteligência de navegação.'
  });
}

// LE05 — Interesse em produtos

if (Number.isFinite(c.views)) {
  stories.push({
    label: 'Interesse em produtos',
    title:
      fmt.format(c.views) +
      ' visualizações de produtos',
    body:
      'Eventos de visualização de produtos registrados ' +
      'no catálogo durante o período selecionado. ' +
      'Não representam vendas realizadas. Fonte: ORI · Inteligência de navegação.'
  });
}

// LE06 — Alcance territorial

const observedUFs = (data.territory ?? [])
  .filter(r =>
    Number.isFinite(r.sessions) &&
    r.sessions > 0
  ).length;

if (observedUFs > 0) {
  stories.push({
    label: 'Alcance territorial',
    title:
      fmt.format(observedUFs) +
      ' UFs com atividade observada',
    body:
      'Unidades federativas brasileiras com sessões ' +
      'observadas no catálogo durante o período. ' +
      'Fonte: ORI · Inteligência de navegação.'
  });
}

  // --------------------------------------------------
  // Controle do drawer
  // --------------------------------------------------

  function open() {
    dialog.current?.showModal();
  }

  function close() {
    dialog.current?.close();
  }

  useEffect(() => {
    const el = dialog.current;

    return () => {
      if (el?.open) el.close();
    };
  }, []);

  // --------------------------------------------------
  // Interface
  // --------------------------------------------------

  return (
    <article className="dig05-card dig05-rank-card">

      <div className="dig05-card-head">
        <h2>Leituras Executivas</h2>
        <span className="dig05-muted">Boletim</span>
      </div>

      {stories.length ? (
        <>
          <div className="dig05-headlines">
            {stories.slice(0, 8).map(story => (
              <div key={story.label}>
                <small>{story.label}</small>
                <strong>{story.title}</strong>
              </div>
            ))}
          </div>

          <button
            className="dig05-text-button dig05-read"
            type="button"
            ref={trigger}
            onClick={open}
          >
            Ler boletim completo →
          </button>
        </>
      ) : (
        empty
      )}

      <dialog
        className="dig05-drawer"
        aria-labelledby="dig05-boletim-title"
        ref={dialog}
        onClose={() => trigger.current?.focus()}
      >
        <header>
          <div>
            <small>ORI · LEITURAS EXECUTIVAS</small>

            <h2 id="dig05-boletim-title">
              Boletim do catálogo
            </h2>

            <p>{label} · Dados observados</p>
          </div>

          <button
            type="button"
            autoFocus
            onClick={close}
            aria-label="Fechar boletim"
          >
            ×
          </button>
        </header>

        <div className="dig05-drawer-body">

          {stories.map(story => (
            <section key={story.label}>
              <small>{story.label}</small>
              <h3>{story.title}</h3>
              <p>{story.body}</p>
            </section>
          ))}

          <p>
            As leituras são descritivas. Indicadores
            pendentes de homologação não integram o boletim.
          </p>

        </div>
      </dialog>
    </article>
  );
}
