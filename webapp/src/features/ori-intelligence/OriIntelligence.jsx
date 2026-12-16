import React, { useState, useEffect } from 'react';

import { Trend, Territory, Products, Representatives, Editorial } from './cards.jsx';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import './preview.css';
import { TABS, PERIODS, METRICS } from './config.mjs';
import {emptyData,delta,loadOri,sparkPath,windowFor} from './data.mjs';
import { Audience } from './audience.jsx';
import { ProductsAnalytics } from './products.jsx';
import BehaviorAnalytics from './behavior.jsx';
import CommercialAnalytics from './commercial.jsx';
import { PerformanceAnalytics } from './performance.jsx';
import { LoadingSkeleton } from './LoadingSkeleton.jsx';

const fmt = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});

function Kpis({ data }) {
  const statusLabels = {
    pending: 'Aguardando homologação',
    loading: 'Consultando…',
    unavailable: 'Leitura indisponível',
    unsupported: 'Período não homologado',
    session: 'Sessão administrativa necessária',
  };

  return (
    <div className="dig05-kpi-grid">
      {METRICS.map(([key, label, source]) => {
        const value = data.current[key];
        const change = delta(key, value, data.previous[key]);
        const measured = Number.isFinite(value);
const partial = data.status[key] === 'partial';
const coverage = data.analytics?.metricCoverage?.[key];

const propertyWide =
  source === 'GA4' &&
  data.analytics?.scope === 'property';

const partialLabel = coverage
  ? `Parcial: ${coverage.observed}/${coverage.expected} dias`
  : 'Cobertura parcial';
        const points = data.sparks[key];
        const path = measured && !partial
  ? sparkPath(points)
  : null;

        const changeClass =
          change?.value > 0
            ? 'dig05-up'
            : change?.value < 0
              ? 'dig05-down'
              : '';

        const catalogShare =
          measured && data.current.catalogs > 0
            ? (100 * value) / data.current.catalogs
            : null;

        return (
          <article className="dig05-card dig05-kpi" key={key}>

            <div className="dig05-kpi-head">
              <span title={[
                propertyWide
                  ? 'Fonte: ORI · Inteligência de navegação — ambos os domínios'
                  : 'Fonte: ' + (
                    source === 'GA4'
                      ? 'ORI · Inteligência de navegação'
                      : source === 'Supabase'
                        ? 'Base operacional ORI'
                        : source
                  ),
                partial ? partialLabel : null
              ].filter(Boolean).join(' | ')}>
                {label}
              </span>
            </div>

            <div className="dig05-value-row">
              <strong className="dig05-value">
                {measured
                  ? (partial && key !== 'engagement' ? '≥ ' : '') +
  fmt.format(value) +
                    (key === 'engagement' ? '%' : '')
                  : '—'}
              </strong>

              {path && (
                <svg
                  className="dig05-spark"
                  viewBox="0 0 80 28"
                  role="img"
                  aria-label={'Evolução diária de ' + label}
                >
                  <title>
                    {label} · valores diários:{' '}
                    {points
                      .map(p => p.date + ': ' + p.value)
                      .join('; ')}
                  </title>

                  <path
                    d={path}
                    stroke="#2f6db5"
                    strokeWidth="1.7"
                    fill="none"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>


            <div className="dig05-kpi-foot">

              {!measured ? (
                statusLabels[data.status[key]] ||
                'Sem observação'

              ) : partial ? (
                <span title={partialLabel}>
                  {key === 'engagement'
                    ? 'Taxa observada'
                    : 'Total observado'}
                </span>

              ) : key === 'repCatalogs' ? (
                <>
                  {change && (
                    <span
                      className={changeClass}
                      title="Variação frente ao período anterior"
                    >
                      {change.value > 0 ? '+' : ''}
                      {fmt.format(change.value)}% vs. ant.
                    </span>
                  )}

                  <span title="Participação nos catálogos montados">
                    {catalogShare !== null
                      ? fmt.format(catalogShare) + '% do total'
                      : '—'}
                  </span>
                </>

              ) : change ? (
                <>
                  <span className={changeClass}>
                    {change.value > 0 ? '+' : ''}
                    {fmt.format(change.value)} {change.unit}
                  </span>

                  <span>vs. período anterior</span>
                </>

              ) : key === 'active' ? (
                'Seleções atualizadas no período'

              ) : key === 'reps' ? (
                'de ' + fmt.format(data.repEnabled) + ' habilitados'

              ) : (
                'Comparação indisponível'
              )}

            </div>
          </article>
        );
      })}
    </div>
  );
}

export default function OriIntelligence() {
  const { session, profile, loading: authLoading } = useAuth();

  const [tab, setTab] = useState('Resumo');
  const [period, setPeriod] = useState('30d');
  const [data, setData] = useState(() => emptyData('loading'));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [request, setRequest] = useState(0);

  const userId = session?.user?.id;

  const authorized = Boolean(
    userId &&
    profile?.id === userId &&
    profile?.role === 'admin' &&
    profile?.ativo === true
  );

  useEffect(() => {
    let alive = true;

    setData(emptyData('loading'));
    setLoading(true);
    setError(null);

    if (authLoading) {
      return;
    }

    if (!authorized) {
      setData(emptyData('session'));
      setLoading(false);
      return;
    }

    async function load() {
      try {
        if (!windowFor(period)) {
          if (alive) {
            setData(emptyData('unsupported'));
          }
          return;
        }

        const result = await loadOri(supabase, period);

        if (alive) {
          setData(result);
        }
      } catch {
        if (alive) {
          setData(emptyData('unavailable'));
          setError(
            'Não foi possível consultar os indicadores. Verifique a conexão e tente novamente.'
          );
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      alive = false;
    };
  }, [authorized, authLoading, userId, period, request]);

  if (!authLoading && !authorized) {
    return (
      <div role="alert">
        Acesso restrito a administradores ativos.
      </div>
    );
  }

  const busy = authLoading || loading;

  return (
    <section className="ori-intelligence dig05-shell">

      <div className="dig05-subheader">

        <nav
          className="dig05-tabs"
          aria-label="Lentes de inteligência digital"
        >
          {TABS.map(t => (
            <button
              type="button"
              key={t}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={tab === t ? 'selected' : ''}
            >
              {t}
            </button>
          ))}
        </nav>

        <label className="dig05-period">
          <span>Período</span>

          <select
            value={period}
            onChange={e => {
              if (e.target.value === period) return;
              setLoading(true);
              setPeriod(e.target.value);
            }}
            aria-label="Período de análise"
          >
            {PERIODS.map(([id, label]) => (
              <option
                disabled={!windowFor(id)}
                key={id}
                value={id}
              >
                {label}
              </option>
            ))}
          </select>
        </label>

      </div>

      <div
        className="dig05-content"
        aria-busy={busy}
      >

        {busy ? (
          <LoadingSkeleton tab={tab} />

        ) : error ? (
          <article className="dig05-card dig05-next">
            <h2>Consulta indisponível</h2>
            <p role="alert">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRequest(n => n + 1);
              }}
            >
              Tentar novamente
            </button>
          </article>

        ) : tab === 'Resumo' ? (
          <>
            <Kpis data={data} />

            <div className="dig05-mid">
              <Trend data={data} />
              <Territory data={data} />
            </div>

            <div className="dig05-bottom">
              <Products data={data} />
              <Representatives data={data} />
              <Editorial data={data} period={period} />
            </div>
          </>

        ) : tab === 'Audiência' ? (
          <Audience data={data} />

        ) : tab === 'Produtos' ? (
          <ProductsAnalytics data={data} />

        ) : tab === 'Comportamento' ? (
          <BehaviorAnalytics data={data} />

        ) : tab === 'Comercial' ? (
          <CommercialAnalytics data={data} />

        ) : tab === 'Desempenho' ? (
          <PerformanceAnalytics data={data} />

        ) : null}

      </div>

    </section>
  );
}
