
import React, { useState, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import './catalog-heatmap.css';

const LENSES = [
  ['clicks', 'Cliques'],
  ['scroll', 'Rolagem'],
  ['attention', 'Atenção'],
  ['paths', 'Trajetórias'],
];

const EVIDENCE = {
  exportedAt: '14/12/2026',
  period: '12/12 a 14/12/2026',
  clicks: 24,
  mappedClicks: 14,
  unmappedClicks: 10,
  recordings: 7,
  pageViews: 4,
};

const AREAS = [
  { name: 'Controles laterais', count: 8 },
  { name: 'Área de produtos', count: 4 },
  { name: 'Cabeçalho e pesquisa', count: 2 },
  { name: 'Não localizados', count: 10 },
];

const FILTERS = [
  'Código do produto',
  'Código original',
  'Linha',
  'Marca',
  'Categoria',
  'Aplicação',
  'Famílias',
  'Lançamentos',
];

const LOGO = `${import.meta.env.BASE_URL}assets/logo.png`;

function CatalogReplica({ lens, playing }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const heatId = `${uid}-heat`;
  const attentionId = `${uid}-attention`;
  const pathId = `${uid}-path`;
  const motionPathRef = useRef(null);
    const cursorRef = useRef(null);

    useEffect(() => {
    if (lens !== 'paths') return;

    const path = motionPathRef.current;
    const cursor = cursorRef.current;

    if (!path || !cursor) return;

    const length = path.getTotalLength();
    const duration = 8000;

    let frameId;
    let startTime = null;

    function position(progress) {
        const point = path.getPointAtLength(
        length * progress
        );

        cursor.setAttribute(
        'transform',
        `translate(${point.x},${point.y})`
        );
    }

    position(0);

    if (!playing) return;

    function animate(timestamp) {
        if (startTime === null) {
        startTime = timestamp;
        }

        const progress =
        ((timestamp - startTime) % duration) / duration;

        position(progress);

        frameId = requestAnimationFrame(animate);
    }

    frameId = requestAnimationFrame(animate);

    return () => {
        cancelAnimationFrame(frameId);
    };
    }, [lens, playing]);

  return (
    <svg
      className="ori-hm-replica"
      viewBox="0 0 1351 2688"
      role="img"
      aria-label="Réplica esquemática do catálogo com camada comportamental"
    >
      <defs>
        <radialGradient id={heatId}>
          <stop offset="0%" stopColor="#e60000" stopOpacity=".88" />
          <stop offset="28%" stopColor="#ff4900" stopOpacity=".76" />
          <stop offset="48%" stopColor="#ffd600" stopOpacity=".62" />
          <stop offset="70%" stopColor="#39db48" stopOpacity=".42" />
          <stop offset="85%" stopColor="#00a5ff" stopOpacity=".22" />
          <stop offset="100%" stopColor="#1757e0" stopOpacity="0" />
        </radialGradient>

        <linearGradient id={attentionId}
          x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e60000" stopOpacity=".54" />
          <stop offset="20%" stopColor="#e60000" stopOpacity=".54" />
          <stop offset="20%" stopColor="#1757e0" stopOpacity=".04" />
          <stop offset="100%" stopColor="#1757e0" stopOpacity=".04" />
        </linearGradient>
      </defs>

      <rect width="1351" height="2688" fill="#f6f8fb" />

      {/* Cabeçalho */}
      <rect width="1351" height="68" fill="#fff" />
      <image href={LOGO} x="28" y="12" width="78" height="44"
        preserveAspectRatio="xMidYMid meet" />
      <text x="125" y="39" fontSize="13" fill="#64748b">
        Início
      </text>

      <rect x="226" y="15" width="690" height="38"
        rx="6" fill="#fff" stroke="#dce3ec" />
      <text x="243" y="39" fontSize="13" fill="#98a2b3">
        Pesquisar produtos...
      </text>

      <circle cx="947" cy="34" r="4" fill="#22c55e" />
      <text x="959" y="38" fontSize="11" fill="#64748b">
        Catálogo atualizado
      </text>

      <rect x="1090" y="15" width="145" height="38"
        rx="8" fill="#1356e0" />
      <text x="1162" y="39" fontSize="12" fontWeight="700"
        textAnchor="middle" fill="#fff">
        Gerar catálogo
      </text>

      <rect x="1245" y="15" width="78" height="38"
        rx="8" fill="#fff" stroke="#dce3ec" />
      <text x="1284" y="39" fontSize="12"
        textAnchor="middle" fill="#344054">
        Entrar
      </text>

      {/* Barra lateral */}
      <rect x="0" y="68" width="220" height="2620" fill="#fff" />
      <line x1="220" y1="68" x2="220" y2="2688"
        stroke="#e4e9f0" />

      <text x="16" y="100" fontSize="10"
        fontWeight="700" fill="#98a2b3">
        CATÁLOGO DE PRODUTOS
      </text>

      <text x="16" y="132" fontSize="17"
        fontWeight="800" fill="#172033">
        Filtros
      </text>

      <text x="135" y="130" fontSize="10" fill="#2865aa">
        Limpar filtros
      </text>

      {FILTERS.map((filter, i) => {
        const y = 160 + i * 77;

        return (
          <g key={filter}>
            <text x="16" y={y} fontSize="11.5"
              fontWeight="700" fill="#344054">
              {filter}
            </text>

            <rect x="16" y={y + 10} width="188" height="38"
              rx="7" fill="#fff" stroke="#d7e0ea" />

            <text x="27" y={y + 34}
              fontSize="11" fill="#98a2b3">
              Selecionar
            </text>

            <path d={`M185 ${y + 26} l5 5 l5 -5`}
              fill="none" stroke="#8290a3" strokeWidth="1.5" />
          </g>
        );
      })}

      <rect x="16" y="795" width="188" height="38"
        rx="7" fill="#2865aa" />
      <text x="110" y="819" fontSize="12" fill="#fff"
        textAnchor="middle">
        Salvar seleção
      </text>

      <rect x="16" y="843" width="188" height="38"
        rx="7" fill="#fff" stroke="#d7e0ea" />
      <text x="110" y="867" fontSize="12" fill="#344054"
        textAnchor="middle">
        Minhas seleções
      </text>

      {/* Cabeçalho dos resultados */}
      <text x="248" y="118" fontSize="14"
        fontWeight="700" fill="#182235">
        Produtos
      </text>

      <rect x="1145" y="94" width="178" height="32"
        rx="5" fill="#fff" stroke="#dce3ec" />
      <text x="1158" y="114" fontSize="11" fill="#667085">
        Ordenar por
      </text>

      {/* Grade esquemática: oito colunas */}
      {Array.from({ length: 80 }, (_, i) => {
        const width = (1075 - 7 * 12) / 8;
        const x = 248 + (i % 8) * (width + 12);
        const y = 145 + Math.floor(i / 8) * 247;

        return (
          <g key={i} transform={`translate(${x},${y})`}>
            <rect width={width} height="235"
              rx="7" fill="#fff" stroke="#e0e6ee" />

            <rect x="12" y="12" width={width - 24}
              height="126" rx="5" fill="#f1f4f8" />

            <g transform={`translate(${width / 2},75)`}>
              <rect x="-29" y="-20" width="58" height="40"
                rx="8" fill="#aab6c3" />
              <circle cx="-13" cy="0" r="10"
                fill="#e5eaf0" stroke="#8493a4" strokeWidth="5" />
              <rect x="17" y="-7" width="22" height="14"
                rx="3" fill="#8493a4" />
            </g>

            <line x1="0" y1="150" x2={width} y2="150"
              stroke="#edf1f5" />

            <rect x="10" y="162" width={width * .42}
              height="6" rx="2" fill="#174f96" />

            <rect x="10" y="180" width={width - 20}
              height="5" rx="2" fill="#aab6c3" />

            <rect x="10" y="192" width={width * .65}
              height="5" rx="2" fill="#c7d0db" />

            <rect x="10" y="215" width={width * .42}
              height="4" rx="2" fill="#d2dae3" />
          </g>
        );
      })}

      {/* Intensidade agregada por região, não coordenadas reais */}
      {lens === 'clicks' && (
        <g>
          <rect x="0" y="68" width="220" height="850"
            fill="#ff5500" opacity=".13" />
          <rect x="220" y="145" width="1131" height="2470"
            fill="#ffb800" opacity=".08" />
          <rect width="1351" height="68"
            fill="#ffce00" opacity=".14" />

          {[
            [110, 470, 180, '8'],
            [785, 620, 190, '4'],
            [675, 34, 105, '2'],
          ].map(([x, y, radius, count]) => (
            <g key={count}>
              <circle cx={x} cy={y} r={radius}
                fill={`url(#${heatId})`} />
              <circle cx={x} cy={y} r="25"
                fill="#172033" stroke="#fff" strokeWidth="3" />
              <text x={x} y={y + 8} fontSize="23"
                fontWeight="700" fill="#fff" textAnchor="middle">
                {count}
              </text>
            </g>
          ))}
        </g>
      )}

      {/* Rolagem: distribuição real da amostra */}
      {lens === 'scroll' && (
        <g>
          <rect width="1351" height="2688"
            fill="#ed2525" opacity=".23" />

          {[20, 40, 60, 80, 100].map(depth => {
            const y = 2688 * depth / 100 - 4;
            return (
              <g key={depth}>
                <line x1="0" x2="1351" y1={y} y2={y}
                  stroke="#b91c1c" strokeWidth="3"
                  strokeDasharray="12 8" />
                <rect x="1060" y={y - 36}
                  width="275" height="34" rx="5" fill="#991b1b" />
                <text x="1197" y={y - 13}
                  fontSize="17" fill="#fff" textAnchor="middle">
                  {depth}% da página · 100% de alcance
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Atenção: quatro faixas iniciais */}
      {lens === 'attention' && (
        <g>
          <rect width="1351" height="2688"
            fill={`url(#${attentionId})`} />

          {[5, 10, 15, 20].map(depth => {
            const y = 2688 * depth / 100;
            return (
              <g key={depth}>
                <line x1="0" x2="1351" y1={y} y2={y}
                  stroke="#b91c1c" strokeWidth="2"
                  strokeDasharray="10 6" />
                <rect x="1080" y={y - 38}
                  width="250" height="32" rx="5" fill="#991b1b" />
                <text x="1205" y={y - 16} fontSize="18"
                  textAnchor="middle" fill="#fff">
                  25% da atenção
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Trajetória exclusivamente demonstrativa */}
        {lens === 'paths' && (
        <g>
            <path
            ref={motionPathRef}
            id={pathId}
            d="M570 34 C400 70 110 100 110 330
                S90 540 110 570
                S380 450 430 320
                S680 450 780 620
                S1100 450 1160 34"
            fill="none"
            stroke="#1356e0"
            strokeWidth="5"
            strokeDasharray="12 8"
            opacity=".8"
            />

            <g
            ref={cursorRef}
            transform="translate(570,34)"
            >
            <circle
                r="22"
                fill="#1356e0"
                opacity=".20"
            />

            <path
                d="M0 0 L0 27 L8 19 L15 33 L21 30 L14 17 L26 17 Z"
                fill="#1356e0"
                stroke="#fff"
                strokeWidth="2"
            />
            </g>
        </g>
        )}
    </svg>
  );
}

function Analysis({ lens }) {
  if (lens === 'clicks') {
    return (
      <>
        <span className="ori-hm-label">Cliques registrados</span>
        <strong className="ori-hm-number">24</strong>

        <div className="ori-hm-bars">
          {AREAS.map(area => (
            <div key={area.name}>
              <div className="ori-hm-bar-label">
                <span>{area.name}</span>
                <strong>{area.count}</strong>
              </div>
              <div className="ori-hm-bar-track">
                <div style={{
                  width: `${area.count / EVIDENCE.clicks * 100}%`
                }} />
              </div>
            </div>
          ))}
        </div>

        <div className="ori-hm-note">
          <strong>58,33%</strong> de cobertura por seletor.
          Intensidades agregadas por região.
          Os 10 cliques não localizados não aparecem no mapa.
        </div>
      </>
    );
  }

  if (lens === 'scroll') {
    return (
      <>
        <span className="ori-hm-label">Profundidade alcançada</span>
        <strong className="ori-hm-number">100%</strong>

        <div className="ori-hm-bars">
          {[20, 40, 60, 80, 100].map(depth => (
            <div key={depth}>
              <div className="ori-hm-bar-label">
                <span>{depth}% da página</span>
                <strong>100%</strong>
              </div>
              <div className="ori-hm-bar-track">
                <div style={{ width: '100%' }} />
              </div>
            </div>
          ))}
        </div>

        <div className="ori-hm-note">
          Amostra de quatro observações.
          Não representa toda a audiência do catálogo.
        </div>
      </>
    );
  }

  if (lens === 'attention') {
    return (
      <>
        <span className="ori-hm-label">Faixa de concentração</span>
        <strong className="ori-hm-number">0–20%</strong>

        <div className="ori-hm-bars">
          {['0–5%', '5–10%', '10–15%', '15–20%'].map(range => (
            <div key={range}>
              <div className="ori-hm-bar-label">
                <span>{range} da página</span>
                <strong>25%</strong>
              </div>
              <div className="ori-hm-bar-track">
                <div style={{ width: '25%' }} />
              </div>
            </div>
          ))}
        </div>

        <div className="ori-hm-note">
          A atenção registrada concentrou-se nas quatro
          primeiras faixas da página exportada.
        </div>
      </>
    );
  }

  return (
    <>
      <span className="ori-hm-label">Trajetórias do cursor</span>
      <strong className="ori-hm-demo-title">
        Modo demonstrativo
      </strong>
      <p className="ori-hm-description">
        Representação animada de uma possível navegação
        entre pesquisa, filtros e produtos.
      </p>
      <div className="ori-hm-note">
        Simulação ilustrativa. Não representa movimentos
        capturados de usuários reais.
      </div>
    </>
  );
}

function HeatmapBody({ lens, setLens }) {
  const [playing, setPlaying] = useState(false);

  return (
    <>
      <div className="ori-hm-toolbar">
        <nav className="ori-hm-lenses"
          aria-label="Lentes comportamentais">
          {LENSES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={lens === id}
              className={lens === id ? 'active' : ''}
              onClick={() => {
                setPlaying(false);
                setLens(id);
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        {lens === 'paths' && (
          <button type="button"
            className="ori-hm-action"
            onClick={() => setPlaying(value => !value)}>
            {playing ? '■ Parar' : '▶ Reproduzir'}
          </button>
        )}

        <span className="ori-hm-device">Desktop</span>
      </div>

      <div className="ori-hm-content">
        <div className="ori-hm-viewport" tabIndex={0}
          aria-label="Área rolável do mapa">
          <CatalogReplica lens={lens} playing={playing} />
        </div>

        <aside className="ori-hm-analysis">
          <Analysis lens={lens} />

          <div className="ori-hm-source">
            <strong>ORI · Inteligência comportamental</strong>
            <span>{EVIDENCE.period}</span>
            <span>Exportação: {EVIDENCE.exportedAt}</span>
            <span>ori.com.br/catalogo</span>
          </div>
        </aside>
      </div>
    </>
  );
}

function HeatmapDrawer({ lens, setLens, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const dialog = dialogRef.current;

    document.body.style.overflow = 'hidden';
    dialog.showModal();

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className="ori-hm-drawer"
      aria-label="Mapa de Comportamento ampliado"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="ori-hm-drawer-header">
        <div>
          <h2>Mapa de Comportamento do Catálogo</h2>
          <p>Exploração detalhada · ORI · Inteligência comportamental</p>
        </div>

        <button type="button" className="ori-hm-close"
          aria-label="Fechar mapa" onClick={onClose}>
          ×
        </button>
      </header>

      <HeatmapBody lens={lens} setLens={setLens} />

      <footer className="ori-hm-footer">
        Evidência histórica independente do período global.
        Réplica esquemática da interface.
      </footer>
    </dialog>,
    document.body
  );
}

export default function CatalogHeatmap() {
  const [lens, setLens] = useState('clicks');
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="ori-hm-card">
      <header className="ori-hm-header">
        <div>
          <h3>Mapa de Comportamento do Catálogo</h3>
          <p>Interação e experiência digital</p>
        </div>

        <button type="button"
          className="ori-hm-action"
          onClick={() => setExpanded(true)}>
          ⤢ Expandir mapa
        </button>
      </header>

      <HeatmapBody lens={lens} setLens={setLens} />

      <footer className="ori-hm-footer">
        ORI · Inteligência comportamental · Evidência histórica de 14/12/2026
        · Réplica esquemática · Período independente
      </footer>

      {expanded && (
        <HeatmapDrawer
          lens={lens}
          setLens={setLens}
          onClose={() => setExpanded(false)}
        />
      )}
    </section>
  );
}
