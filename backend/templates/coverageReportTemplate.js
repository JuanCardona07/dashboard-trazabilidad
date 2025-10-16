module.exports = function renderCoverageHTML({
  project,
  metrics,
  generatedAt,
}) {
  const date = new Date(generatedAt).toLocaleString();
  const css = `
    body { font-family: Arial, Helvetica, sans-serif; color:#222; }
    .header { border-bottom:1px solid #ddd; margin-bottom:16px; }
    h1 { margin:0 0 4px; font-size:22px; }
    small { color:#777; }
    table { width:100%; border-collapse: collapse; margin: 12px 0; }
    th, td { border:1px solid #e5e5e5; padding:6px 8px; font-size:12px; }
    th { background:#f7f7f7; text-align:left; }
    .tag { display:inline-block; padding:2px 8px; background:#efefef; border-radius:10px; font-size:11px; }
    .grid-2 { display:grid; grid-template-columns: 1fr 1fr; gap:16px; }
  `;
  const totals = metrics.totals;
  return `
<!doctype html>
<html>
<head><meta charset="utf-8"><style>${css}</style><title>Reporte de Cobertura</title></head>
<body>
  <div class="header">
    <h1>Reporte de Cobertura</h1>
    <div><b>Proyecto:</b> ${project.name} &nbsp; <span class="tag">${
    project.id
  }</span></div>
    <small>Generado: ${date}</small>
  </div>

  <h3>Totales</h3>
  <table>
    <tr><th>Requisitos</th><th>Con enlaces</th><th>Cobertura (%)</th><th>Con pruebas PASSED</th><th>Cobertura PASSED (%)</th></tr>
    <tr>
      <td>${totals.requirements}</td>
      <td>${totals.requirementsWithLinks}</td>
      <td>${totals.coveragePercent}%</td>
      <td>${totals.requirementsWithPassed}</td>
      <td>${totals.passedCoveragePercent}%</td>
    </tr>
  </table>

  <div class="grid-2">
    <div>
      <h3>Cobertura por Prioridad</h3>
      <table>
        <tr><th>Prioridad</th><th># Reqs</th><th>Con Enlace</th><th>Con PASSED</th><th>Cover (%)</th><th>Cover PASSED (%)</th></tr>
        ${metrics.byPriority
          .map(
            (p) => `
          <tr>
            <td>${p.priority}</td>
            <td>${p.requirements}</td>
            <td>${p.withLinks}</td>
            <td>${p.withPassed}</td>
            <td>${p.coveragePercent}%</td>
            <td>${p.passedCoveragePercent}%</td>
          </tr>
        `
          )
          .join("")}
      </table>
    </div>

    <div>
      <h3>Estados</h3>
      <table>
        <tr><th>Estado Requisitos</th><th>Cant.</th></tr>
        ${metrics.requirementStatus
          .map((s) => `<tr><td>${s.status}</td><td>${s.count}</td></tr>`)
          .join("")}
      </table>
      <table>
        <tr><th>Estado Pruebas</th><th>Cant.</th></tr>
        ${metrics.testStatus
          .map((s) => `<tr><td>${s.status}</td><td>${s.count}</td></tr>`)
          .join("")}
      </table>
    </div>
  </div>
</body>
</html>`;
};
