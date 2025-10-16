import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

/**
 * exportMatrixPdf({ projectName, headers, rows })
 * headers: ["REQ", "T1", "T2", ...]
 * rows: [["REQ-1 Foo", "✔", "–", ...], ...]
 */
export function exportMatrixPdf({ projectName = "", headers = [], rows = [] }) {
  const title = `Matriz de Trazabilidad — ${projectName || "Proyecto"}`;
  const createdAt = new Date().toLocaleString();
  const doc = new jsPDF({ orientation: "landscape", unit: "pt" });

  const margin = { top: 56, right: 28, bottom: 36, left: 28 };
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  doc.setFontSize(12);
  doc.text(title, margin.left, 34);
  doc.setFontSize(9);
  doc.text(`Generado: ${createdAt}`, pageW - margin.right, 34, {
    align: "right",
  });

  autoTable(doc, {
    head: [headers],
    body: rows,
    startY: margin.top,
    margin,
    // Estilos
    styles: {
      fontSize: 8,
      cellPadding: 2,
      halign: "center",
      valign: "middle",
      overflow: "linebreak",
    },
    headStyles: { fillColor: [33, 33, 33], textColor: 255 },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    tableWidth: "wrap",
    columnStyles: {
      0: { halign: "left", cellWidth: "wrap" },
    },

    didDrawPage: (data) => {
      doc.setFontSize(12);
      doc.text(title, margin.left, 34);
      doc.setFontSize(9);
      doc.text(`Generado: ${createdAt}`, pageW - margin.right, 34, {
        align: "right",
      });

      const str = `Página ${doc.internal.getNumberOfPages()}`;
      doc.text(str, pageW - margin.right, pageH - 16, { align: "right" });
    },
  });

  const safeName = (projectName || "project")
    .toString()
    .trim()
    .replace(/[^\w\-]+/g, "_")
    .slice(0, 60);

  doc.save(`matrix_${safeName}.pdf`);
}
