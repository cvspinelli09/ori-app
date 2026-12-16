import React from 'react';
import worldGeoRaw from './world-countries.geojson?raw';

const geo = JSON.parse(worldGeoRaw);

const names = new Intl.DisplayNames(
  ['pt-BR'],
  { type: 'region' }
);

export function countryName(code, fallback) {
  if (!/^[A-Z]{2}$/.test(code ?? '')) {
    return fallback;
  }

  return names.of(code) ?? fallback;
}

function project([lon, lat]) {
  return [
    (lon + 180) * 2,
    (85 - lat) * 2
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
        const [x, y] = project(point);

        return `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
      }).join(' ') + ' Z'
    ).join(' ')
  ).join(' ');
}

const countries = geo.features
  .filter(f => f.properties.ADM0_A3 !== 'ATA')
  .map(f => ({
    id: f.properties.ADM0_A3,
    code: f.properties.ISO_A2_EH,
    name: f.properties.ADMIN,
    path: geometryPath(f.geometry)
  }));

export function WorldMap({ rows = [], onBrazil }) {
  const values = new Map(
    rows
      .filter(r => r.code)
      .map(r => [r.code, r.value])
  );

  const max = Math.max(
    1,
    ...rows.map(r => r.value)
      .filter(Number.isFinite)
  );

  return (
    <div className="aud-world-map">

      <svg
        viewBox="0 0 720 290"
        role="group"
        aria-label="Distribuição geográfica mundial"
      >
        {countries.map(country => {
          const value = values.get(country.code);
          const measured = Number.isFinite(value);
          const brazil = country.code === 'BR';

          const label =
            countryName(country.code, country.name) +
            ': ' +
            (measured
              ? value.toLocaleString('pt-BR')
              : 'Sem observação');

          return (
            <path
              key={country.id}
              d={country.path}
              fillRule="evenodd"
              fill={
                measured && value > 0
                  ? `rgba(36,104,180,${Math.max(
                      .25,
                      Math.sqrt(value / max)
                    )})`
                  : '#e8edf2'
              }
              stroke="#fff"
              strokeWidth=".65"
              className={
                brazil ? 'aud-map-interactive' : ''
              }
              role={brazil ? 'button' : undefined}
              tabIndex={brazil ? 0 : undefined}
              aria-label={label}
              onClick={brazil ? onBrazil : undefined}
              onKeyDown={brazil ? e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onBrazil();
                }
              } : undefined}
            >
              <title>{label}</title>
            </path>
          );
        })}
      </svg>

      <div className="aud-map-caption">
        Malha mundial · Natural Earth
      </div>

    </div>
  );
}