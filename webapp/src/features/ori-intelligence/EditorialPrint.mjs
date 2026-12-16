function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]
  );
}

function formatDate(value) {
  if (!value) return '';

  const date = String(value).slice(0, 10);

  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split('-').reverse().join('/')
    : date;
}

export function printEditorial({
  title,
  summary,
  readings = [],
  window: reportWindow,
  source
}) {
  const popup = window.open(
    '',
    '_blank',
    'width=1000,height=850'
  );

  if (!popup) {
    alert('Permita a abertura de janelas para imprimir o boletim.');
    return;
  }

  popup.opener = null;

  const from = reportWindow?.startDate
    ?? reportWindow?.windowFrom
    ?? reportWindow?.from;

  const to = reportWindow?.endDate
    ?? reportWindow?.windowTo
    ?? reportWindow?.to;

  const period = from && to
    ? `${formatDate(from)} a ${formatDate(to)}`
    : 'Período não identificado';

  const logo = new URL(
    `${import.meta.env.BASE_URL}assets/logo.png`,
    window.location.origin
  ).href;

  const issued = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo'
  });

  const articles = readings.map((reading, i) => `
    <article>
      <div class="eyebrow">
        ${String(i + 1).padStart(2, '0')}
        · ${escapeHtml(reading.title)}
      </div>

      <h2>${escapeHtml(reading.headline)}</h2>

      <h3>Interpretação</h3>
      <p>${escapeHtml(reading.body)}</p>

      <div class="perspective">
        <h3>Perspectiva estratégica</h3>
        <p>${escapeHtml(reading.insight)}</p>
      </div>

      ${reading.limitation ? `
        <p class="method">
          <strong>Nota metodológica:</strong>
          ${escapeHtml(reading.limitation)}
        </p>
      ` : ''}
    </article>
  `).join('');

  popup.document.open();

  popup.document.write(`
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)} | ORI Intelligence</title>

<style>
@page {
  size: A4 portrait;
  margin: 14mm 13mm 16mm;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: Arial, Helvetica, sans-serif;
  color: #182235;
  font-size: 10pt;
  line-height: 1.55;
  print-color-adjust: exact;
  -webkit-print-color-adjust: exact;
}

.report-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12pt;
  border-bottom: 2.5pt solid #2865aa;
}

.identity {
  display: flex;
  align-items: center;
  gap: 12pt;
}

.identity img {
  width: 65pt;
  height: 48pt;
  object-fit: contain;
}

.brand {
  font-size: 16pt;
  font-weight: bold;
  color: #123354;
}

.subtitle {
  font-size: 8pt;
  color: #667085;
}

.document-type {
  text-align: right;
  font-size: 8pt;
  color: #123354;
}

h1 {
  margin: 18pt 0 4pt;
  font-size: 22pt;
  line-height: 1.2;
  color: #123354;
}

.period {
  font-size: 9pt;
  color: #667085;
}

.summary {
  margin: 18pt 0;
  padding: 12pt;
  background: #f0f4f8;
  border-left: 3pt solid #2865aa;
  break-inside: avoid;
}

.summary h3 {
  margin-top: 0;
}

article {
  padding: 14pt 0;
  border-top: 1pt solid #dce4ee;
  break-inside: avoid;
  page-break-inside: avoid;
}

.eyebrow {
  font-size: 8pt;
  color: #2865aa;
  font-weight: bold;
  text-transform: uppercase;
  letter-spacing: .5pt;
}

h2 {
  font-size: 16pt;
  line-height: 1.3;
  color: #123354;
  margin: 5pt 0 10pt;
  break-after: avoid;
}

h3 {
  font-size: 10pt;
  color: #123354;
  margin: 8pt 0 4pt;
  break-after: avoid;
}

p {
  margin: 4pt 0 8pt;
  orphans: 3;
  widows: 3;
}

.perspective {
  padding: 9pt 11pt;
  background: #f6f8fb;
  border-left: 2pt solid #2865aa;
}

.perspective h3 {
  margin-top: 0;
}

.perspective p {
  margin-bottom: 0;
}

.method {
  margin-top: 9pt;
  font-size: 8pt;
  color: #667085;
}

.report-footer {
  margin-top: 16pt;
  padding-top: 10pt;
  border-top: 1.5pt solid #2865aa;
  font-size: 8pt;
  color: #667085;
  break-inside: avoid;
}

.signature {
  display: flex;
  justify-content: space-between;
  margin-top: 12pt;
}

@media screen {
  body {
    max-width: 210mm;
    padding: 14mm 13mm;
    margin: 20px auto;
    background: white;
  }
}
</style>
</head>

<body>
  <header class="report-header">
    <div class="identity">
      <img src="${escapeHtml(logo)}" alt="ORI">
      <div>
        <div class="brand">ORI Intelligence</div>
        <div class="subtitle">
          Inteligência digital do catálogo
        </div>
      </div>
    </div>

    <div class="document-type">
      <strong>BOLETIM EXECUTIVO</strong><br>
      USO ADMINISTRATIVO INTERNO
    </div>
  </header>

  <h1>${escapeHtml(title)}</h1>

  <div class="period">
    Período analisado: ${escapeHtml(period)}
  </div>

  <section class="summary">
    <h3>Síntese executiva</h3>
    <p>${escapeHtml(summary)}</p>
  </section>

  ${articles}

  <footer class="report-footer">
    <strong>Fontes e metodologia</strong>
    <p>${escapeHtml(source)}</p>

    <p>Emissão: ${escapeHtml(issued)}</p>

    <div class="signature">
      <span>ORI Intelligence | Nexverso</span>
      <span>Documento de uso interno</span>
    </div>
  </footer>
</body>
</html>
  `);

  popup.document.close();

  async function readyToPrint() {
    const images = [...popup.document.images];

    await Promise.allSettled(
      images.map(img => img.decode())
    );

    if (!popup.closed) {
      popup.focus();
      popup.print();
    }
  }

  if (popup.document.readyState === 'complete') {
    readyToPrint();
  } else {
    popup.addEventListener(
      'load',
      readyToPrint,
      { once: true }
    );
  }
}