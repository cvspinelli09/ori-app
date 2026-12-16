import React from 'react';
import './loading-skeleton.css';

const layouts = {
  Resumo: {
    middle: [2, 1],
    bottom: [1, 1, 1]
  },
  'Audiência': {
    middle: [2, 1, 1],
    bottom: [1, 1, 1]
  },
  Produtos: {
    middle: [2, 1, 1],
    bottom: [1, 1, 1]
  },
  Comportamento: {
    middle: [1],
    bottom: [1, 1, 1]
  },
  Comercial: {
    middle: [2, 1, 1],
    bottom: [1, 1, 1]
  },
  Desempenho: {
    middle: [2, 1, 1],
    bottom: [2, 2, 3, 3]
  }
};

function Bone({ width = '100%', height = 12 }) {
  return (
    <div
      className="ori-sk-bone"
      style={{ width, height }}
    />
  );
}

function SkeletonKpi() {
  return (
    <div className="ori-sk-card ori-sk-kpi">
      <Bone width="65%" height={10} />
      <Bone width="72%" height={28} />
      <Bone width="85%" height={9} />
    </div>
  );
}

function SkeletonCard({ chart = false }) {
  return (
    <div className="ori-sk-card ori-sk-panel">
      <Bone width="48%" height={14} />
      <Bone width="65%" height={9} />

      {chart ? (
        <div className="ori-sk-chart">
          <Bone width="100%" height="100%" />
        </div>
      ) : (
        <div className="ori-sk-rows">
          {[85, 68, 76, 48, 60].map((width, i) => (
            <div className="ori-sk-row" key={i}>
              <Bone width={`${width}%`} height={10} />
              <Bone height={7} />
            </div>
          ))}
        </div>
      )}

      <Bone width="45%" height={8} />
    </div>
  );
}

function SkeletonGrid({ columns, variant }) {
  return (
    <div
      className={`ori-sk-grid ori-sk-${variant}`}
      style={{
        '--ori-sk-columns': columns
          .map(n => `minmax(0, ${n}fr)`)
          .join(' ')
      }}
    >
      {columns.map((_, i) => (
        <SkeletonCard
          key={i}
          chart={variant === 'middle' && i === 0}
        />
      ))}
    </div>
  );
}

export function LoadingSkeleton({ tab }) {
  const layout = layouts[tab] ?? layouts.Resumo;

  return (
    <div
      className="ori-sk"
      role="status"
      aria-label={`Carregando dados de ${tab}`}
    >
      <div className="ori-sk-kpis" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <SkeletonKpi key={i} />
        ))}
      </div>

      <div aria-hidden="true">
        <SkeletonGrid
          columns={layout.middle}
          variant="middle"
        />

        <SkeletonGrid
          columns={layout.bottom}
          variant="bottom"
        />
      </div>
    </div>
  );
}