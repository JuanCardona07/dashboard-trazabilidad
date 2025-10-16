import jsPDF from "jspdf";

/**
 * Convierte un nodo SVG a dataURL PNG
 */
export function svgNodeToPngDataUrl(svgNode, width = 800, height = 400) {
  return new Promise((resolve, reject) => {
    try {
      const svg = svgNode.cloneNode(true);
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svg.setAttribute("width", width);
      svg.setAttribute("height", height);

      const svgData = new XMLSerializer().serializeToString(svg);
      const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8"});
      const url = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx = drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = (e) => reject(e);
      img.src = url;
    } catch (e) {
      reject(e);
    }
  });
}

/**
 * genera un PDF ad-hoc con jsPDF
 * @param {Object} opts
 * @param {Object} opts.title
 * @param {Object} opts.metrics
 * @param {HTLMLElement} [opts.donutSvg] - nodo SVG del donut
 * @param {Object} [opts.fileName]
 */

export async function exportAdHocPdf({ title, metrics, donutSvg, fileName = "reporte.pdf" }) {
  const doc = new jsPDF({ unit: "pt", format: "a4"});
  const margin = 40;
  let y = margin;

  doc.setFontSize(10);
  doc.text(title || "Reporte", margin, y);
  y += 28;

  if(metrics?.totals) {
    doc.setFontSize(11);
    doc.text(`Requisitos: ${metrics.totals.requirements}`, margin, y); y += 16;
    doc.text(`Con enlaces: ${metrics.totals.requirementsWithLinks}`, margin, y); y += 16;
    doc.text(`Cobertura: ${metrics.totals.coveragePercent}`, margin, y); y += 16;
    doc.text(`Cobertura PASSED: ${metrics.totals.passedCoveragePercent}`, margin, y); y += 24;
  }

  if(donutSvg) {
    try {
      const png = await svgNodeToPngDataUrl(donutSvg, 640, 260);
      doc.addImage(png, "PNG", margin, y, 520, 210);
      y += 220
    } catch (e) {
      doc.setFontSize(10);
      doc.setTextColor(200, 0, 0);
      doc.text("No se pudo incrustar el gráfico.", margin, y);
      y += 16;
      doc.setTextColor(0, 0, 0);
    }
  }
  doc.save(fileName);
}
