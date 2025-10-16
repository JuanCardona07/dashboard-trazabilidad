module.exports = function renderMatrixHTML({
  project,
  requirements,
  tests,
  links,
  generatedAt,
}) {
  const date = new Date(generatedAt).toLocaleString();
  const testIndex = {};
  tests.forEach((t, i) => (testIndex[t.id] = i));

  const matrixRows = requirements.map((r) => {
    const row = Array(tests.length).fill(0);
    for (const l of links) {
      if (l.requirementId === r.id) {
        const idx = testIndex[l.testId];
        if (idx !== undefined) row[idx] = 1;
      }
    }
    return { r, row };
  });

  const css = `
    body { font-family: Arial, Helvetica, sans-serif; color:#222; }
    .header { border-bottom:1px solid #ddd; margin-bottom:16px; }
    h1 { margin:0 0 4px; font-size:22px; }
    small { color:#777; }
    table { width:100%; border-collapse: collapse; margin: 12px 0; table-layout: fixed; }
    th, td { border:1px solid #e5e5e5; padding:6px 8px; font-size:11px; text-align:center; }
    th:first-child, td:first-child { text-align:left; width: 220px; }
    .ok { background: #e6ffed; }
  `;

  return `
<!doctype html>
<html>
<head><meta charset="utf-8"><style>${css}</style><title>Matriz de Trazabilidad</title></head>
<body>
  <div class="header">
    <h1>Matriz de Trazabilidad</h1>
    <div><b>Proyecto:</b> ${project.name}</div>
    <small>Generado: ${date}</small>
  </div>

  <table>
    <tr>
      <th>Requisito</th>
      ${tests.map((t) => `<th>${t.name}</th>`).join("")}
    </tr>
    ${matrixRows
      .map(
        (m) => `
      <tr>
        <td>${m.r.code} - ${m.r.title}</td>
        ${m.row
          .map((v) => (v ? `<td class="ok">✔</td>` : `<td>–</td>`))
          .join("")}
      </tr>
    `
      )
      .join("")}
  </table>
</body>
</html>`;
};
