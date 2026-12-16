import React, { useState, useEffect, useRef } from 'react';

import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';

import './commercial.css';

import { RankingDrawerButton } from './RankingDrawer.jsx';
import { printEditorial } from './EditorialPrint.mjs';

const fmt = n =>
  Number.isFinite(n)
    ? n.toLocaleString('pt-BR')
    : '—';

const pct = (n, total) =>
  Number.isFinite(n) &&
  Number.isFinite(total) &&
  total > 0
    ? `${(100 * n / total).toLocaleString('pt-BR', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1
      })}%`
    : '—';

const dateLabel = date => {
  const [y, m, d] = String(date).split('-');
  return `${d}.${m}.${y?.slice(-2)}`;
};

function eventReport(data, position = 'current') {
  return data.analytics?.reports?.[position]?.catalog_events;
}

function eventCount(data, event, position = 'current') {
  const report = eventReport(data, position);

  if (
    !report ||
    report.state !== 'ok' ||
    report.complete !== true ||
    !Array.isArray(report.rows)
  ) return null;

  const rows = report.rows.filter(
    r => r.dimensions?.eventName === event
  );

  if (!rows.length) return 0;
  if (rows.length !== 1) return null;

  const n = rows[0].metrics?.eventCount;

  return Number.isFinite(n) && n >= 0
    ? n
    : null;
}

function comparison(value, previous) {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) return null;

  return 100 * (value - previous) / previous;
}

function CommercialKPIs({ data }) {
  const c = data.current ?? {};
  const p = data.previous ?? {};
  const m = data.commercial ?? {};

  const items = [
    ['Clientes ativos', c.active, null],
    ['Representantes ativos', c.reps, null],
    ['Seleções salvas', m.selections, null],
    ['Catálogos gerados', c.catalogs, p.catalogs],
    ['Catálogos por representantes', c.repCatalogs, p.repCatalogs],
    ['PDFs solicitados',
      eventCount(data, 'pdf_requested'),
      eventCount(data, 'pdf_requested', 'previous')],
    ['PDFs gerados',
      eventCount(data, 'pdf_ready'),
      eventCount(data, 'pdf_ready', 'previous')],
    ['Impressões solicitadas',
      eventCount(data, 'pdf_print_requested'),
      eventCount(data, 'pdf_print_requested', 'previous')]
  ];

  return (
    <div className="ori-co-kpis">
      {items.map(([label, value, previous]) => {
        const change = comparison(value, previous);

        return (
          <article className="ori-co-kpi" key={label}>
            <span>{label}</span>
            <strong>{fmt(value)}</strong>

            <small className={
              change === null
                ? ''
                : change > 0
                  ? 'positive'
                  : change < 0
                    ? 'negative'
                    : ''
            }>
              {change === null
                ? 'Sem comparação'
                : `${change > 0 ? '+' : ''}${change.toFixed(1).replace('.', ',')}%`}
            </small>
          </article>
        );
      })}
    </div>
  );
}

function Card({ title, subtitle, children, action }) {
  return (
    <section className="ori-co-card">
      <header className="ori-co-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>

        {action}
      </header>

      {children}
    </section>
  );
}

function Lenses({ items, value, onChange }) {
  return (
    <div className="ori-co-lenses">
      {items.map(([key, label]) => (
        <button
          type="button"
          key={key}
          aria-pressed={value === key}
          className={value === key ? 'active' : ''}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Empty({ text = 'Dados indisponíveis no período' }) {
  return (
    <div className="ori-co-empty">
      {text}
    </div>
  );
}

function CommercialTrend({ data }) {
  const [lens, setLens] = useState('catalogs');

  const options = [
    ['activeClients', 'Clientes'],
    ['selections', 'Seleções'],
    ['catalogs', 'Catálogos'],
    ['repCatalogs', 'Representantes'],
    ['documents', 'Documentos']
  ];

  let series = data.commercial?.series ?? [];

  if (lens === 'documents') {
    const report =
      data.analytics?.reports?.current?.catalog_events_daily;

    const days = new Map();

    if (
      report?.state === 'ok' &&
      report.complete === true &&
      Array.isArray(report.rows)
    ) {
      for (const row of report.rows) {
        const raw = String(row.dimensions?.date ?? '');

        if (!/^\d{8}$/.test(raw)) continue;

        const date =
          `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}`;

        if (!days.has(date)) {
          days.set(date, {
            requested: 0,
            ready: 0,
            printed: 0
          });
        }

        const n = row.metrics?.eventCount;
        if (!Number.isFinite(n) || n < 0) continue;

        const day = days.get(date);

        switch (row.dimensions?.eventName) {
          case 'pdf_requested':
            day.requested += n;
            break;
          case 'pdf_ready':
            day.ready += n;
            break;
          case 'pdf_print_requested':
            day.printed += n;
            break;
        }
      }
    }

    series = series.map(row => ({
      date: row.date,
      requested: days.get(row.date)?.requested ?? null,
      ready: days.get(row.date)?.ready ?? null,
      printed: days.get(row.date)?.printed ?? null
    }));
  }

  const lines = lens === 'documents'
    ? [
        ['requested', 'Solicitações', '#2865aa'],
        ['ready', 'PDFs gerados', '#16835b'],
        ['printed', 'Impressões', '#d58a24']
      ]
    : [[
        lens,
        options.find(item => item[0] === lens)?.[1],
        '#2865aa'
      ]];

  const available = series.some(row =>
    lines.some(([key]) => Number.isFinite(row[key]))
  );

  return (
    <Card
      title="Evolução Comercial"
      subtitle="Atividade operacional ao longo do período"
    >
      <Lenses
        items={options}
        value={lens}
        onChange={setLens}
      />

      {available ? (
        <div className="ori-co-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={series}
              margin={{ top: 12, right: 18, bottom: 4, left: -14 }}
            >
              <CartesianGrid
                stroke="#e8edf3"
                vertical={false}
              />

              <XAxis
                dataKey="date"
                tickFormatter={dateLabel}
                tick={{ fontSize: 10 }}
                minTickGap={28}
              />

              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10 }}
              />

              <Tooltip
                labelFormatter={dateLabel}
                formatter={(value, name) => [fmt(value), name]}
              />

              {lines.map(([key, name, color]) => (
                <Line
                  key={key}
                  dataKey={key}
                  name={name}
                  stroke={color}
                  strokeWidth={2}
                  type="linear"
                  connectNulls={false}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <Empty />}

      <div className="ori-co-legend">
        {lines.map(([key, name, color]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {name}
          </span>
        ))}
      </div>

      <footer className="ori-co-source">
        {lens === 'documents'
          ? 'ORI · Inteligência de navegação'
          : 'ORI · Registros operacionais'}
      </footer>
    </Card>
  );
}

function RepresentativesRanking({ data }) {
  const [lens, setLens] = useState('leads');

  const rows = (data.representatives ?? [])
    .filter(r =>
      Number.isFinite(r[lens]) && r[lens] > 0
    )
    .sort((a, b) => b[lens] - a[lens]);

  const max = rows[0]?.[lens] ?? 0;

  const total = data.current?.repCatalogs;

  return (
    <Card
      title="Atividade dos Representantes"
      subtitle="Atividade comercial por representante"
      action={
        <RankingDrawerButton
          title="Atividade dos Representantes"
          rows={data.representatives ?? []}
          metric={lens}
          metricLabel={
            lens === 'leads' ? 'Catálogos' : 'Seleções'
          }
          reportType={
            lens === 'leads' ? 'repCatalogs' : 'repSelections'
          }
          window={data.analytics?.window}
          lenses={[
            {
              metric: 'leads',
              label: 'Catálogos',
              reportType: 'repCatalogs'
            },
            {
              metric: 'selections',
              label: 'Seleções',
              reportType: 'repSelections'
            }
          ]}
        />
      }
    >
      <Lenses
        items={[
          ['leads', 'Catálogos'],
          ['selections', 'Seleções']
        ]}
        value={lens}
        onChange={setLens}
      />

      {rows.length ? (
        <div className="ori-co-ranking">
          {rows.slice(0, 5).map((row, i) => (
            <div className="ori-co-rank-row" key={row.id}>
              <span className="ori-co-position">
                {String(i + 1).padStart(2, '0')}
              </span>

              <div className="ori-co-rank-content">
                <span>{row.name}</span>

                <div className="ori-co-track">
                  <div style={{
                    width: `${100 * row[lens] / max}%`
                  }} />
                </div>
              </div>

              <strong>{fmt(row[lens])}</strong>

              {lens === 'leads' && (
                <small>{pct(row[lens], total)}</small>
              )}
            </div>
          ))}
        </div>
      ) : <Empty text={
        data.repStatus === 'measured'
          ? 'Nenhuma atividade positiva registrada'
          : 'Atividade dos representantes indisponível'
      } />}

      <footer className="ori-co-source">
        ORI · Atividade dos representantes
      </footer>
    </Card>
  );
}

function MetricRow({ label, value, detail }) {
  return (
    <div className="ori-co-metric-row">
      <span>{label}</span>

      <div>
        <strong>{fmt(value)}</strong>
        {detail && <small>{detail}</small>}
      </div>
    </div>
  );
}

function ClientActivity({ data }) {
  const m = data.commercial ?? {};
  const active = data.current?.active;

  return (
    <Card
      title="Atividade dos Clientes"
      subtitle="Utilização das seleções por clientes identificados"
    >
      <div className="ori-co-feature">
        <strong>{pct(active, m.registeredClients)}</strong>
        <span>Clientes cadastrados com atividade</span>
      </div>

      <MetricRow
        label="Clientes cadastrados"
        value={m.registeredClients}
      />

      <MetricRow
        label="Clientes com atividade"
        value={active}
      />

      <MetricRow
        label="Com uma seleção"
        value={m.clientsWithOneSelection}
      />

      <MetricRow
        label="Com múltiplas seleções"
        value={m.clientsWithMultipleSelections}
      />

      <footer className="ori-co-source">
        ORI · Registros de seleções
      </footer>
    </Card>
  );
}

function Documents({ data }) {
  const requested = eventCount(data, 'pdf_requested');
  const ready = eventCount(data, 'pdf_ready');
  const printed = eventCount(data, 'pdf_print_requested');

  const items = [
    ['PDFs solicitados', requested, '#2865aa'],
    ['PDFs gerados', ready, '#16835b'],
    ['Impressões solicitadas', printed, '#d58a24']
  ];

  const max = Math.max(
    1,
    ...items.map(item =>
      Number.isFinite(item[1]) ? item[1] : 0
    )
  );

  return (
    <Card
      title="Geração de Documentos"
      subtitle="Utilização dos recursos documentais"
    >
      <div className="ori-co-document-bars">
        {items.map(([label, value, color]) => (
          <div key={label}>
            <div className="ori-co-bar-label">
              <span>{label}</span>
              <strong>{fmt(value)}</strong>
            </div>

            <div className="ori-co-track">
              <div style={{
                background: color,
                width: Number.isFinite(value)
                  ? `${100 * value / max}%`
                  : '0%'
              }} />
            </div>
          </div>
        ))}
      </div>

      <p className="ori-co-note">
        Eventos agregados independentes.
        Não representam um funil de conversão.
      </p>

      <footer className="ori-co-source">
        ORI · Inteligência de navegação
      </footer>
    </Card>
  );
}

function CommercialParticipation({ data }) {
  const total = data.current?.catalogs;
  const attributed = data.current?.repCatalogs;
  const other = data.commercial?.catalogsWithoutRepresentative;

  const valid =
    Number.isFinite(total) &&
    Number.isFinite(attributed) &&
    Number.isFinite(other) &&
    total > 0 &&
    attributed + other === total;

  const share = valid
    ? 100 * attributed / total
    : 0;

  return (
    <Card
      title="Participação Comercial"
      subtitle="Atribuição dos catálogos gerados"
    >
      <div className="ori-co-feature">
        <strong>
          {valid ? pct(attributed, total) : '—'}
        </strong>

        <span>Catálogos atribuídos a representantes</span>
      </div>

      {valid && (
        <div className="ori-co-stacked">
          <div style={{
            width: `${share}%`,
            background: '#2865aa'
          }} />

          <div style={{
            width: `${100 - share}%`,
            background: '#b8c9dc'
          }} />
        </div>
      )}

      <MetricRow
        label="Com representante atribuído"
        value={attributed}
      />

      <MetricRow
        label="Sem representante atribuído"
        value={other}
      />

      <MetricRow
        label="Total de catálogos"
        value={total}
      />

      <footer className="ori-co-source">
        ORI · Registros de catálogos
      </footer>
    </Card>
  );
}

function CommercialEditorialDrawer({ readings, data, onClose }) {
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

  const period = from && to
    ? `${dateLabel(String(from).slice(0, 10))} a ${dateLabel(String(to).slice(0, 10))}`
    : 'Período selecionado no painel';

  const summary = [
    readings[0]?.headline,
    readings[1]?.headline,
    readings[2]?.headline
  ].filter(Boolean).join(' · ') + '. ' +
    'O boletim analisa a adoção do catálogo digital, ' +
    'a participação da rede de representantes e a ' +
    'utilização dos recursos comerciais pelos clientes.';

  function handlePrint() {
    printEditorial({
      title: 'Inteligência Comercial',
      summary,
      readings,
      window: w,
      source:
        'ORI · Base operacional e inteligência de navegação. ' +
        'Registros de catálogos, seleções e eventos documentais. ' +
        'Os indicadores representam atividades identificadas ' +
        'na plataforma, não resultados efetivos de vendas.'
    });
  }

  return (
    <dialog
      ref={ref}
      className="ori-hm-drawer"
      style={{ width: 'min(760px, 96vw)' }}
      aria-label="Boletim de inteligência comercial"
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
          <h2>Inteligência Comercial</h2>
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
        <p className="ori-hm-label">{period}</p>

        <p style={{ color: '#526174', fontSize: 13 }}>
          {summary}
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
              {reading.source}
            </footer>
          </article>
        ))}
      </div>
    </dialog>
  );
}

function CommercialEditorial({ data }) {
  const [open, setOpen] = useState(false);
  const c = data.current ?? {};
  const p = data.previous ?? {};
  const m = data.commercial ?? {};

  const pdfs = eventCount(data, 'pdf_ready');
  const prints = eventCount(data, 'pdf_print_requested');

  const growth = comparison(c.catalogs, p.catalogs);

  const activeReps = data.repStatus === 'measured'
    ? (data.representatives ?? []).filter(row =>
        (Number.isFinite(row.leads) && row.leads > 0) ||
        (Number.isFinite(row.selections) && row.selections > 0)
      ).length
    : null;

  const headline = (n, label) =>
    Number.isFinite(n)
      ? `${fmt(n)} ${label}`
      : 'Indicador indisponível';

  const readings = [
    [
      'Adoção comercial',
      headline(c.catalogs, 'catálogos gerados'),
      growth === null
        ? 'Sem comparação disponível'
        : `${growth > 0 ? '+' : ''}${growth.toLocaleString('pt-BR', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
          })}% frente ao período anterior`
    ],
    [
      'Atuação dos representantes',
      headline(activeReps, 'representantes com atividade'),
      `${pct(activeReps, m.enabledRepresentatives)} da rede habilitada`
    ],
    [
      'Engajamento dos clientes',
      headline(c.active, 'clientes com atividade'),
      `${pct(c.active, m.registeredClients)} da base cadastrada`
    ],
    [
      'Utilização documental',
      headline(pdfs, 'PDFs gerados'),
      headline(prints, 'solicitações de impressão')
    ],
    [
      'Participação comercial',
      `${pct(c.repCatalogs, c.catalogs)} dos catálogos atribuídos`,
      `${fmt(c.repCatalogs)} de ${fmt(c.catalogs)} catálogos`
    ],
    [
      'Intensidade de utilização',
      headline(m.clientSelections, 'seleções de clientes'),
      headline(
        m.clientsWithMultipleSelections,
        'clientes com múltiplas seleções'
      )
    ]
  ];

  const analyses = [
    {
      body: Number.isFinite(c.catalogs)
        ? `Foram registrados ${fmt(c.catalogs)} catálogos no período analisado. ${readings[0][2]}. O indicador dimensiona a utilização do catálogo como instrumento de apoio à atividade comercial.`
        : 'O volume de catálogos ainda não está disponível para análise.',

      insight:
        'O acompanhamento da evolução dos catálogos poderá orientar ações de divulgação, capacitação e ampliação da utilização da plataforma. A comparação entre períodos permitirá avaliar a continuidade da adoção comercial.',

      limitation:
        'Os registros de geração de catálogos não correspondem necessariamente a documentos distintos, propostas comerciais ou vendas realizadas.',

      source: 'ORI · Registros de catálogos'
    },

    {
      body: Number.isFinite(activeReps)
        ? `${fmt(activeReps)} representantes apresentaram atividade em pelo menos uma das funcionalidades analisadas: geração de catálogos ou atualização de seleções. A participação corresponde a ${pct(activeReps, m.enabledRepresentatives)} da rede habilitada.`
        : 'A atividade da rede de representantes ainda não pode ser caracterizada integralmente.',

      insight:
        'A identificação dos representantes com e sem atividade observada permite direcionar iniciativas de capacitação e acompanhamento comercial. A distribuição individual dos registros poderá auxiliar a gestão na identificação de oportunidades de ampliação da adesão à plataforma.',

      limitation:
        'A ausência de registros nessas funcionalidades não significa ausência de trabalho, atendimento ou vendas por parte do representante.',

      source: 'ORI · Atividade dos representantes'
    },

    {
      body: Number.isFinite(c.active) &&
            Number.isFinite(m.registeredClients)
        ? `Dos ${fmt(m.registeredClients)} clientes cadastrados, ${fmt(c.active)} apresentaram atividade identificada nas seleções, correspondendo a ${pct(c.active, m.registeredClients)} da base cadastrada.`
        : 'A participação dos clientes cadastrados ainda não pode ser determinada.',

      insight:
        'O acompanhamento da utilização por clientes poderá subsidiar ações de relacionamento, divulgação das funcionalidades e incentivo à adoção do catálogo digital. A evolução desse indicador permitirá avaliar a ampliação do alcance operacional da plataforma.',

      limitation:
        'O indicador considera clientes identificados nas seleções atualizadas durante o período, não abrangendo necessariamente toda a audiência do catálogo.',

      source: 'ORI · Registros de seleções'
    },

    {
      body: Number.isFinite(pdfs) &&
            Number.isFinite(prints)
        ? `Foram registrados ${fmt(pdfs)} eventos de conclusão da geração de PDFs e ${fmt(prints)} solicitações de impressão. Esses indicadores dimensionam a utilização dos recursos documentais disponíveis no catálogo.`
        : 'Os registros documentais ainda não permitem uma caracterização completa da utilização.',

      insight:
        'A utilização de documentos poderá contribuir para apresentações de produtos, consultas técnicas, atendimento a clientes e preparação de propostas. O aprofundamento dessa análise permitirá compreender melhor o papel do catálogo nas atividades comerciais externas à plataforma.',

      limitation:
        'Geração de PDFs e solicitações de impressão são eventos independentes. Não representam um funil de conversão nem comprovam a impressão física dos documentos.',

      source: 'ORI · Inteligência de navegação'
    },

    {
      body: Number.isFinite(c.repCatalogs) &&
            Number.isFinite(c.catalogs) &&
            c.catalogs > 0
        ? `Dos ${fmt(c.catalogs)} catálogos registrados, ${fmt(c.repCatalogs)} possuem atribuição a representantes comerciais, correspondendo a ${pct(c.repCatalogs, c.catalogs)} do total.`
        : 'A participação dos representantes na geração de catálogos ainda não pode ser determinada.',

      insight:
        'O acompanhamento da participação atribuída à rede comercial permitirá avaliar a incorporação do catálogo às atividades dos representantes. Também poderá orientar melhorias nos mecanismos de identificação e atribuição da atividade comercial.',

      limitation:
        'Catálogos sem representante atribuído não devem ser automaticamente classificados como atividade de clientes ou vendas diretas.',

      source: 'ORI · Registros de catálogos'
    },

    {
      body: Number.isFinite(m.clientSelections) &&
            Number.isFinite(m.clientsWithMultipleSelections)
        ? `Foram identificadas ${fmt(m.clientSelections)} seleções de clientes no período. Entre os clientes com atividade, ${fmt(m.clientsWithMultipleSelections)} apresentaram mais de uma seleção atualizada.`
        : 'A intensidade de utilização das seleções ainda não pode ser caracterizada.',

      insight:
        'A identificação de clientes com múltiplas seleções poderá ajudar a compreender a incorporação do catálogo às suas rotinas operacionais. Futuramente, análises de recorrência e histórico individual poderão subsidiar iniciativas de relacionamento e desenvolvimento comercial.',

      limitation:
        'Múltiplas seleções não comprovam frequência de acesso, intenção de compra ou realização de pedidos.',

      source: 'ORI · Registros de seleções'
    }
  ];

  const bulletin = readings.map(
    ([title, headline, detail], i) => ({
      title,
      headline,
      detail,
      ...analyses[i]
    })
  );

  return (
    <Card
      title="Leituras Executivas"
      subtitle="Interpretação dos indicadores comerciais"
      action={
        <button
          type="button"
          className="ori-hm-action"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          Ler boletim completo →
        </button>
      }
    >
      <div className="ori-co-readings">
        {readings.map(([title, text, detail]) => (
          <div key={title}>
            <span>{title}</span>
            <strong>{text}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      {open && (
        <CommercialEditorialDrawer
          readings={bulletin}
          data={data}
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}

export default function CommercialAnalytics({ data }) {
  return (
    <div className="dig05-commercial">

      <CommercialKPIs data={data} />

      <div className="ori-co-middle">
        <CommercialTrend data={data} />
        <RepresentativesRanking data={data} />
        <ClientActivity data={data} />
      </div>

      <div className="ori-co-bottom">
        <Documents data={data} />
        <CommercialParticipation data={data} />
        <CommercialEditorial data={data} />
      </div>

    </div>
  );
}