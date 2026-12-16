import React, {
  useState,
  useEffect,
  useRef,
  useId
} from 'react';

import { createPortal } from 'react-dom';

import './ranking-drawer.css';

const fmt = new Intl.NumberFormat('pt-BR');

const normalize = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const escapeHtml = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]
  );

function formatDate(value) {
  const match = String(value ?? '')
    .match(/^(\d{4})-(\d{2})-(\d{2})/);

  return match
    ? `${match[3]}/${match[2]}/${match[1]}`
    : '—';
}

const REPORT_TYPES = {
    repCatalogs: {
    column: 'Representante',
    count: 'Representantes no ranking',
    total: 'Catálogos atribuídos',
    detail: 'Total dos representantes listados',
    search: 'Pesquisar representante...',
    share: true,
    definitionTitle: 'O que são catálogos atribuídos?',
    definition: 'São registros de montagem de catálogos associados a representantes comerciais identificados no sistema ORI.',
    notes: 'Fonte: Base operacional ORI. A participação percentual considera os catálogos dos representantes listados. Os registros não representam pedidos ou vendas efetivadas.'
  },

  repSelections: {
    column: 'Representante',
    count: 'Representantes no ranking',
    total: 'Seleções atualizadas',
    detail: 'Total dos representantes listados',
    search: 'Pesquisar representante...',
    share: true,
    definitionTitle: 'O que são seleções atualizadas?',
    definition: 'São seleções de produtos existentes no catálogo digital cuja última atualização ocorreu no período analisado.',
    notes: 'Fonte: Base operacional ORI. A participação percentual considera as seleções dos representantes listados. Não representa necessariamente visitas distintas, pedidos ou vendas.'
  },

  interactions: {
    column: 'Tipo de interação', count: 'Tipos de interação',
    total: 'Total de interações', detail: 'Soma dos eventos listados',
    search: 'Pesquisar interação...',
    definitionTitle: 'O que são eventos?',
    definition: 'Eventos são registros de ações e atividades realizadas no catálogo digital, como pesquisas, aplicação de filtros, visualizações de produtos e solicitações de PDF. Um mesmo visitante pode gerar diversos eventos durante uma única visita. Por exemplo, realizar cinco pesquisas gera cinco eventos de pesquisa.',
    notes: 'Fonte: ORI · Inteligência de navegação — Catálogo ORI. Contagem dos eventos autorizados no período. Não representa usuários únicos, sessões ou vendas.'
  },
  pages: {
    column: 'Página', count: 'Páginas no ranking',
    total: 'Total de visualizações', detail: 'Soma das visualizações listadas',
    search: 'Pesquisar página...',
    definitionTitle: 'O que são visualizações de páginas?',
    definition: 'Uma visualização é registrada quando uma página do catálogo digital é exibida. Um mesmo visitante pode visualizar a mesma página diversas vezes durante sua navegação. Esses indicadores permitem identificar as áreas mais acessadas do catálogo, mas não representam a quantidade de visitantes únicos ou vendas realizadas.',
    notes: 'Fonte: ORI · Inteligência de navegação — Catálogo ORI. Visualizações por caminho de página no escopo catalogado. Não representa visitantes únicos.'
  }
};

function printRanking({
  title,
  rows,
  products,
  metric,
  metricLabel,
  period,
  reportType,
  consolidatedData = null
}) {
  const consolidated = consolidatedData !== null;

  const report = consolidated
    ? consolidatedData.report
    : REPORT_TYPES[reportType];
  const printWindow = window.open(
    '',
    '_blank',
    'width=1000,height=800'
  );

  if (!printWindow) {
    alert('Permita pop-ups para imprimir o relatório.');
    return;
  }

  printWindow.opener = null;

  const logoUrl = new URL(
    `${import.meta.env.BASE_URL}assets/logo.png`,
    window.location.origin
    ).href;

  const issued = new Date().toLocaleString(
    'pt-BR',
    { timeZone: 'America/Sao_Paulo' }
  );

  const total = rows.reduce(
    (sum, row) => sum + row[metric],
    0
  );

  const leader = rows.reduce(
    (best, row) =>
      !best || row[metric] > best[metric]
        ? row
        : best,
    null
  );

  const columns = products
    ? `
      <colgroup>
        <col style="width:7%">
        <col style="width:12%">
        <col style="width:65%">
        <col style="width:16%">
      </colgroup>
    `
    : `
      <colgroup>
        <col style="width:10%">
        <col style="width:65%">
        <col style="width:25%">
      </colgroup>
    `;

  const headings = products
    ? `
      <th>Pos.</th>
      <th>Código</th>
      <th>Descrição</th>
      <th class="numeric">
        ${escapeHtml(metricLabel)}
      </th>
    `
    : `
      <th>Pos.</th>
      <th>${escapeHtml(report?.column ?? 'Classificação')}</th>
      <th class="numeric">
        ${escapeHtml(metricLabel)}
      </th>
    `;

  const body = rows.map(row => `
    <tr>
      <td class="position">${row.position}</td>

      ${
        products
          ? `
            <td class="product-code">
              ${escapeHtml(row.code ?? row.itemId)}
            </td>
            <td>
              ${escapeHtml(row.description ?? '—')}
            </td>
          `
          : `
            <td>
              ${escapeHtml(row.name)}
            </td>
          `
      }

      <td class="numeric metric">
        ${fmt.format(row[metric])}
      </td>
    </tr>
  `).join('');

  const leaderName = leader
    ? products
      ? leader.code ?? leader.itemId
      : leader.name
    : '—';

  const consolidatedColumns = `
    <colgroup>
      <col style="width:44%">
      <col style="width:14%">
      <col style="width:14%">
      <col style="width:14%">
      <col style="width:14%">
    </colgroup>
  `;

  const consolidatedHeadings = `
    <th>Representante</th>
    <th class="numeric">Catálogos</th>
    <th class="numeric">Part. %</th>
    <th class="numeric">Seleções</th>
    <th class="numeric">Part. %</th>
  `;

  let consolidatedBody = '';
  let consolidatedFooter = '';
  let consolidatedSummary = '';

  if (consolidated) {
    const {
      catalogsTotal,
      selectionsTotal,
      countText,
      shareText
    } = consolidatedData;

    const cells = (catalogs, selections) => `
      <td class="numeric">
        ${escapeHtml(countText(catalogs))}
      </td>
      <td class="numeric">
        ${escapeHtml(shareText(catalogs, catalogsTotal))}
      </td>
      <td class="numeric">
        ${escapeHtml(countText(selections))}
      </td>
      <td class="numeric">
        ${escapeHtml(shareText(selections, selectionsTotal))}
      </td>
    `;

    consolidatedBody = rows.map(row => `
      <tr>
        <td>${escapeHtml(row.name)}</td>
        ${cells(row.leads, row.selections)}
      </tr>
    `).join('');

    consolidatedFooter = `
      <tfoot>
        <tr style="font-weight:700;background:#e8eef5">
          <td>Total</td>
          ${cells(catalogsTotal, selectionsTotal)}
        </tr>
      </tfoot>
    `;

    const summaryItem = (label, value, detail) => `
      <div class="summary-item">
        <div class="summary-label">
          ${escapeHtml(label)}
        </div>
        <div class="summary-value">
          ${escapeHtml(countText(value))}
        </div>
        <div class="summary-detail">
          ${escapeHtml(detail)}
        </div>
      </div>
    `;

    consolidatedSummary = [
      summaryItem(
        'Representantes com atividade',
        rows.length,
        'Catálogos e/ou seleções'
      ),
      summaryItem(
        'Catálogos atribuídos',
        catalogsTotal,
        'Total dos representantes listados'
      ),
      summaryItem(
        'Seleções atualizadas',
        selectionsTotal,
        'Total dos representantes listados'
      )
    ].join('');
  }

  printWindow.document.open();

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">

        <title>
          ORI Intelligence — ${escapeHtml(title)}
        </title>

        <style>
          @page {
            size: A4 portrait;
            margin: 14mm 13mm 16mm;
          }

          * {
            box-sizing: border-box;
          }

          html {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          body {
            margin: 0;
            background: white;
            color: #172b42;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 9pt;
            line-height: 1.4;
          }

          .report-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2.5pt solid #2868b4;
            padding-bottom: 12pt;
            margin-bottom: 18pt;
          }

          .identity {
            display: flex;
            align-items: center;
            gap: 12pt;
          }

          .brand {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 65pt;
            height: 48pt;
            padding: 0;
            background: transparent;
            border: none;
            }

            .brand img {
            display: block;
            width: 100%;
            height: 100%;
            object-fit: contain;
            }

          .brand-title {
            font-size: 16pt;
            font-weight: 700;
            color: #123354;
          }

          .brand-subtitle {
            font-size: 8pt;
            color: #64748b;
            margin-top: 3pt;
          }

          .document-type {
            text-align: right;
            color: #64748b;
            font-size: 7pt;
            letter-spacing: .5pt;
          }

          .document-type strong {
            display: block;
            margin-bottom: 4pt;
            color: #123354;
            font-size: 8pt;
          }

          h1 {
            margin: 0 0 6pt;
            font-size: 19pt;
            color: #123354;
            font-weight: 600;
          }

          .report-period {
            color: #64748b;
            font-size: 9pt;
            margin-bottom: 15pt;
          }

          .summary {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8pt;
            margin-bottom: 16pt;
            break-inside: avoid;
          }

          .summary-item {
            border: .7pt solid #dce4ee;
            border-top: 2pt solid #2868b4;
            padding: 10pt;
            background: #f8fafc;
            min-width: 0;
          }

          .summary-label {
            font-size: 8pt;
            color: #64748b;
            margin-bottom: 5pt;
          }

          .summary-value {
            font-size: 17pt;
            font-weight: 700;
            color: #123354;
            overflow-wrap: anywhere;
          }

          .summary-detail {
            font-size: 8pt;
            color: #475569;
            margin-top: 3pt;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
          }

          thead {
            display: table-header-group;
          }

          th {
            background: #123354;
            color: white;
            text-align: left;
            padding: 7pt 5pt;
            font-size: 8pt;
            font-weight: 600;
          }

          td {
            padding: 5pt;
            border-bottom: .5pt solid #dce4ee;
            vertical-align: middle;
            font-size: 8pt;
            overflow-wrap: anywhere;
          }

          tbody tr:nth-child(even) {
            background: #f1f5f9;
          }

          tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }

          .numeric {
            text-align: right;
            font-variant-numeric: tabular-nums;
          }

          .metric {
            font-weight: 600;
          }

          .position {
            color: #64748b;
          }

          .product-code {
            font-weight: 600;
            color: #123354;
          }

          .report-notes {
            margin-top: 14pt;
            padding-top: 9pt;
            border-top: 1pt solid #2868b4;
            color: #64748b;
            font-size: 7.5pt;
            line-height: 1.6;
            break-inside: avoid;
          }

          .report-footer {
            display: flex;
            justify-content: space-between;
            gap: 10pt;
            margin-top: 10pt;
            font-size: 7pt;
            color: #64748b;
          }

          .print-toolbar {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 20pt;
          }

          .print-toolbar button {
            background: #2868b4;
            color: white;
            border: 0;
            border-radius: 4px;
            padding: 10px 18px;
            cursor: pointer;
          }

          @media screen {
            body {
              max-width: 210mm;
              padding: 14mm 13mm;
              margin: 20px auto;
              box-shadow: 0 0 15px #0002;
            }

            html {
              background: #e8edf2;
            }
          }

          @media print {
            .print-toolbar {
              display: none !important;
            }

            body {
              padding: 0;
              margin: 0;
              box-shadow: none;
            }
          }
        </style>
      </head>

      <body>

        <div class="print-toolbar">
          <button onclick="window.print()">
            Imprimir / Salvar PDF
          </button>
        </div>

        <header class="report-header">
          <div class="identity">
            <div class="brand">
                <img
                    src="${escapeHtml(logoUrl)}"
                    alt="ORI Auto Peças"
                />
            </div>

            <div>
              <div class="brand-title">
                ORI Intelligence
              </div>

              <div class="brand-subtitle">
                Inteligência digital do catálogo
              </div>
            </div>
          </div>

          <div class="document-type">
            <strong>RELATÓRIO ANALÍTICO</strong>
            USO ADMINISTRATIVO INTERNO
          </div>
        </header>

        <h1>${escapeHtml(title)}</h1>

        <div class="report-period">
          Período analisado: ${escapeHtml(period)}
        </div>

        <section class="summary">
        ${consolidated ? consolidatedSummary : `

          <div class="summary-item">
            <div class="summary-label">
              ${products
                ? 'Produtos distintos'
                : escapeHtml(report?.count ?? 'Classificações no ranking')}
            </div>

            <div class="summary-value">
              ${fmt.format(rows.length)}
            </div>

            <div class="summary-detail">
              Registros da listagem integral
            </div>
          </div>

          <div class="summary-item">
            <div class="summary-label">
              ${products
                ? escapeHtml(metricLabel)
                : escapeHtml(report?.total ?? 'Visualizações associadas')}
            </div>

            <div class="summary-value">
              ${fmt.format(total)}
            </div>

            <div class="summary-detail">
              ${products
                ? 'Total dos itens listados'
                : escapeHtml(report?.detail ?? 'Soma das classificações')}
            </div>
          </div>

          <div class="summary-item">
            <div class="summary-label">
              Líder do ranking
            </div>

            <div class="summary-value">
              ${escapeHtml(leaderName)}
            </div>

            <div class="summary-detail">
              ${leader
                ? fmt.format(leader[metric])
                : '—'}
              ${escapeHtml(metricLabel.toLowerCase())}
            </div>
          </div>
          `}
        </section>

        <table>
          ${consolidated ? consolidatedColumns : columns}

          <thead>
            <tr>
              ${consolidated ? consolidatedHeadings : headings}
            </tr>
          </thead>

          <tbody>
            ${consolidated ? consolidatedBody : body}
          </tbody>

          ${consolidated ? consolidatedFooter : ''}
        </table>

        <section class="report-notes">
          <strong>Notas metodológicas</strong><br>
          ${report?.definition
            ? `<strong>${escapeHtml(report.definitionTitle)}</strong><br>
              ${escapeHtml(report.definition)}<br><br>`
            : ''}

          ${report ? escapeHtml(report.notes) : `
          Fonte: ORI · Inteligência de navegação e cadastro de produtos ORI.<br>

          Visualizações representam interesse observado,
          não vendas realizadas.<br>

          ${
            products
              ? 'O relatório apresenta os itens com visualizações registradas no período.'
              : 'Um produto pode pertencer a múltiplas classificações. Os totais associados não representam necessariamente visualizações únicas.'
          }

          `}
          <br>
          Emissão: ${escapeHtml(issued)}
        </section>

        <footer class="report-footer">
          <span>ORI Intelligence | Nexverso</span>
          <span>Documento de uso interno</span>
        </footer>

      </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();

  const openPrint = async () => {
    if (printWindow.closed) return;

    await Promise.allSettled(
        Array.from(printWindow.document.images)
        .map(img => img.decode())
    );

    if (printWindow.closed) return;

    printWindow.focus();
    printWindow.print();
    };

    if (printWindow.document.readyState === 'complete') {
    openPrint();
    } else {
    printWindow.addEventListener(
        'load',
        openPrint,
        { once: true }
    );
    }
}

export function RankingDrawer({
  title,
  rows = [],
  metric: initialMetric = 'views',
  metricLabel: initialMetricLabel = 'Visualizações',
  products = false,
  reportType: initialReportType,
  lenses = [],
  window: reportWindow,
  onClose
}) {
  const consolidated = lenses.some(
    lens => lens.metric === 'leads'
  ) && lenses.some(
    lens => lens.metric === 'selections'
  );

  const metric = initialMetric;
  const metricLabel = initialMetricLabel;
  const reportType = initialReportType;

  const validCount = value =>
    Number.isFinite(value) && value >= 0;

  const consolidatedRows = consolidated
    ? rows.filter(row =>
        (validCount(row.leads) && row.leads > 0) ||
        (validCount(row.selections) && row.selections > 0)
      ).sort((a, b) =>
        (b.leads ?? 0) - (a.leads ?? 0) ||
        (b.selections ?? 0) - (a.selections ?? 0) ||
        String(a.name ?? '').localeCompare(
          String(b.name ?? ''), 'pt-BR'
        )
      )
    : [];

  const consolidatedTotal = key =>
    consolidatedRows.length &&
    consolidatedRows.every(row => validCount(row[key]))
      ? consolidatedRows.reduce(
          (sum, row) => sum + row[key], 0
        )
      : null;

  const catalogsTotal = consolidatedTotal('leads');
  const selectionsTotal = consolidatedTotal('selections');

  const countText = value =>
    validCount(value) ? fmt.format(value) : '—';

  const shareText = (value, total) =>
    validCount(value) && validCount(total) && total > 0
      ? (value / total).toLocaleString('pt-BR', {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1
        })
      : '—';

  const report = consolidated
    ? {
        column: 'Representante',
        search: 'Pesquisar representante...',
        definitionTitle: 'Como interpretar a atividade dos representantes?',
        definition:
          'Catálogos correspondem aos registros de geração atribuídos a representantes. Seleções correspondem às listas de produtos cuja última atualização ocorreu no período analisado.',
        notes:
          'Fonte: Base operacional ORI. As participações percentuais são calculadas separadamente para cada indicador, considerando a listagem integral. Os registros não representam pedidos ou vendas efetivadas.'
      }
    : REPORT_TYPES[reportType];
  const [query, setQuery] = useState('');
  const [ascending, setAscending] = useState(false);

  const panelRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = 'hidden';

    closeRef.current?.focus();

    function handleKey(event) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusable = [
        ...panelRef.current.querySelectorAll(
          'button:not([disabled]), input, [tabindex="0"]'
        )
      ];

      const first = focusable[0];
      const last = focusable.at(-1);

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = previousOverflow;

      document.removeEventListener(
        'keydown',
        handleKey
      );

      previousFocus?.focus();
    };
  }, [onClose]);

  const ranked = rows
    .filter(row =>
      Number.isFinite(row[metric]) &&
      row[metric] > 0
    )
    .slice()
    .sort((a, b) => b[metric] - a[metric])
    .map((row, index) => ({
      ...row,
      position: index + 1
    }));

  const term = normalize(query.trim());
  const consolidatedVisible = (
    ascending
      ? consolidatedRows.slice().reverse()
      : consolidatedRows
  ).filter(row => normalize(row.name).includes(term));

  const displayedCount = consolidated
    ? consolidatedVisible.length
    : null;

  const ordered = ascending
    ? ranked.slice().reverse()
    : ranked;

  const visible = ordered.filter(row =>
    normalize([
      row.name,
      row.code,
      row.itemId,
      row.description
    ].join(' ')).includes(term)
  );

  const from =
    reportWindow?.startDate ??
    reportWindow?.windowFrom ??
    reportWindow?.from;

  const to =
    reportWindow?.endDate ??
    reportWindow?.windowTo ??
    reportWindow?.to;

  const period =
    from && to
      ? `${formatDate(from)} a ${formatDate(to)}`
      : 'Período selecionado no painel';

  return createPortal(
    <div
      className="ori-rd-overlay"
      onClick={onClose}
    >
      <aside
        ref={panelRef}
        className={`ori-rd-panel ${products ? 'ori-rd-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={event => event.stopPropagation()}
      >
        <header className="ori-rd-header">
          <div>
            <small>ORI INTELLIGENCE</small>

            <h2 id={titleId}>{title}</h2>

            <p>{period}</p>
          </div>

          <button
            ref={closeRef}
            type="button"
            className="ori-rd-close"
            aria-label="Fechar ranking"
            onClick={onClose}
          >
            ×
          </button>
        </header>

          {report?.definition && (
          <section style={{
            margin: '16px 24px 0',
            padding: '14px 16px',
            background: '#f6f8fb',
            borderLeft: '3px solid #2865aa',
            borderRadius: '4px',
            fontSize: '12px',
            lineHeight: 1.6,
            color: '#475467'
          }}>
            <strong style={{ color: '#182235' }}>
              {report.definitionTitle}
            </strong>

            <p style={{ margin: '6px 0 0' }}>
              {report.definition}
            </p>
          </section>
        )}

        <div className="ori-rd-toolbar">
          <input
            type="search"
            aria-label="Pesquisar no ranking"
            placeholder={
              products
                ? 'Pesquisar código ou descrição...'
                : (report?.search ?? 'Pesquisar classificação...')
            }
            value={query}
            onChange={event =>
              setQuery(event.target.value)
            }
          />

          <button
            onClick={() =>
              setAscending(value => !value)
            }
          >
            {ascending ? '↑ Crescente' : '↓ Decrescente'}
          </button>

          <button
            type="button"
            className="ori-rd-print"
            disabled={
              consolidated
                ? !consolidatedRows.length
                : !ranked.length
            }
            onClick={() => printRanking({
              title,
              rows: consolidated
                ? (
                    ascending
                      ? consolidatedRows.slice().reverse()
                      : consolidatedRows
                  )
                : ordered,
              products,
              metric,
              metricLabel,
              period,
              reportType,
              consolidatedData: consolidated
                ? {
                    report,
                    catalogsTotal,
                    selectionsTotal,
                    countText,
                    shareText
                  }
                : null
            })}
          >
            Imprimir / PDF
          </button>
        </div>

        <div className="ori-rd-summary">
          <span>
            {fmt.format(consolidated ? displayedCount : visible.length)} de{' '}
            {fmt.format(consolidated ? consolidatedRows.length : ranked.length)} registros
          </span>

          <span>
            Impressão da lista completa
          </span>
        </div>

        <div className="ori-rd-table-wrap">
          {consolidated ? (
            <table className="ori-rd-table">
              <thead>
                <tr>
                  <th>Representante</th>
                  <th className="ori-rd-number">Catálogos</th>
                  <th className="ori-rd-number">Part. %</th>
                  <th className="ori-rd-number">Seleções</th>
                  <th className="ori-rd-number">Part. %</th>
                </tr>
              </thead>

              <tbody>
                {consolidatedVisible.map(row => (
                    <tr key={row.id}>
                      <td>{row.name}</td>

                      <td className="ori-rd-number">
                        {countText(row.leads)}
                      </td>

                      <td className="ori-rd-number">
                        {shareText(row.leads, catalogsTotal)}
                      </td>

                      <td className="ori-rd-number">
                        {countText(row.selections)}
                      </td>

                      <td className="ori-rd-number">
                        {shareText(row.selections, selectionsTotal)}
                      </td>
                    </tr>
                  ))}
              </tbody>

              <tfoot>
                <tr>
                  <td><strong>Total</strong></td>

                  <td className="ori-rd-number">
                    <strong>{countText(catalogsTotal)}</strong>
                  </td>

                  <td className="ori-rd-number">
                    <strong>{shareText(catalogsTotal, catalogsTotal)}</strong>
                  </td>

                  <td className="ori-rd-number">
                    <strong>{countText(selectionsTotal)}</strong>
                  </td>

                  <td className="ori-rd-number">
                    <strong>{shareText(selectionsTotal, selectionsTotal)}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          ) : (
          <table className="ori-rd-table">
            <thead>
              <tr>
                <th>Pos.</th>

                {products ? (
                  <>
                    <th>Imagem</th>
                    <th>Código</th>
                    <th>Descrição</th>
                  </>
                ) : (
                  <th>{report?.column ?? 'Classificação'}</th>
                )}

                <th className="ori-rd-number">
                  {metricLabel}
                </th>
              </tr>
            </thead>

            <tbody>
              {visible.map(row => (
                <tr key={row.position}>
                  <td>{row.position}º</td>

                  {products ? (
                    <>
                      <td>
                        {row.image && (
                          <img
                            src={row.image}
                            alt=""
                            loading="lazy"
                            onError={event => {
                              event.currentTarget.style.visibility =
                                'hidden';
                            }}
                          />
                        )}
                      </td>

                      <td>{row.code ?? row.itemId}</td>

                      <td>{row.description ?? '—'}</td>
                    </>
                  ) : (
                    <td>{row.name}</td>
                  )}

                  <td className="ori-rd-number">
                    {fmt.format(row[metric])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}

          {!(consolidated ? displayedCount : visible.length) && (
            <div className="ori-rd-empty">
              Nenhum registro encontrado.
            </div>
          )}
        </div>

        <footer className="ori-rd-footer">
          {report?.notes ?? 'Fonte: ORI · Inteligência de navegação e cadastro ORI. Visualizações representam interesse, não vendas realizadas.'}
        </footer>
      </aside>
    </div>,
    document.body
  );
}

export function RankingDrawerButton(props) {
  const [open, setOpen] = useState(false);

  const close = React.useCallback(
    () => setOpen(false),
    []
  );

  return (
    <>
      <button
        type="button"
        className="ori-rd-trigger"
        disabled={!props.rows?.some(row => {
          const consolidated =
            props.lenses?.some(
              lens => lens.metric === 'leads'
            ) &&
            props.lenses?.some(
              lens => lens.metric === 'selections'
            );

          return consolidated
            ? (
                (Number.isFinite(row.leads) && row.leads > 0) ||
                (Number.isFinite(row.selections) && row.selections > 0)
              )
            : row[props.metric ?? 'views'] > 0;
        })}
        onClick={() => setOpen(true)}
      >
        Ver ranking completo →
      </button>

      {open && (
        <RankingDrawer
          {...props}
          onClose={close}
        />
      )}
    </>
  );
}
