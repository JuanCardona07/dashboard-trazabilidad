import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import { useToast } from "../context/ToastContext";

export default function Reports() {
  const { id: projectId } = useParams();
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const apiBase = useMemo(() => {
    const base = api?.defaults?.baseURL || "";
    return String(base).replace(/\/$/, "");
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/reports", { params: { projectId } });
      setItems(Array.isArray(data?.data) ? data.data : []);
    } catch {
      toast.error("No se pudieron cargar los reportes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) load();
  }, [projectId]);

  const genCoverage = async (format) => {
    setGenerating(true);
    try {
      await api.post("/reports/coverage", {
        projectId,
        ...(format ? { format } : {}),
      });
      toast.success(`Reporte ${format?.toUpperCase?.() || "JSON"} generado`);
      await load();
    } catch (e) {
      const msg =
        e?.response?.data?.message ||
        (format === "pdf" ? "Error generando PDF" : "Error generando reporte");
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  const [busy, setBusy] = useState(false);

  const genJson = async () => {
    try {
      setBusy(true);
      await api.post("/api/reports/generate", { projectId });
      toast.success("Reporte JSON generado");
      load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "Error generando reporte");
    } finally {
      setBusy(false);
    }
  };

  const genPdf = async () => {
    try {
      setBusy(true);
      await api.post("/api/reports/generate", { projectId, format: "pdf" });
      toast.success("Reporte PDF generado");
      load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "Error generando PDF");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () =>
    window.open(
      `${apiBase}/reports/matrix/csv?projectId=${projectId}`,
      "_blank"
    );

  const exportPdf = () =>
    window.open(
      `${apiBase}/reports/matrix/pdf?projectId=${projectId}`,
      "_blank"
    );

  const importGithub = async () => {
    const repoUrl = prompt(
      "URL del repo GitHub (https://github.com/owner/repo):"
    );
    if (!repoUrl) return;
    const token = prompt(
      "Token GitHub (si el repo es privado). Déjalo vacío si es público:",
      ""
    );
    try {
      await api.post("/projects/import", {
        provider: "github",
        repoUrl,
        token: token || undefined,
        importIssues: true,
      });
      toast.success("Importación completada");
      setPage(1);
      load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "Error importando");
    }
  };

  const columns = [
    { key: "reportType", header: "Tipo", className: "w-32" },
    {
      key: "createdAt",
      header: "Fecha",
      render: (r) => new Date(r.createdAt).toLocaleString(),
    },
    { key: "fileName", header: "Archivo PDF" },
    {
      key: "actions",
      header: "Acciones",
      className: "w-80",
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          <a
            className="px-3 py-1.5 text-sm rounded border"
            href={`/api/reports/${r.id}/download.json`}
            target="_blank"
            rel="noreferrer"
          >
            JSON
          </a>
          <a
            className="px-3 py-1.5 text-sm rounded border"
            href={`/api/reports/${r.id}/view.pdf`}
            target="_blank"
            rel="noreferrer"
            title="Ver PDF en el navegador"
          >
            Ver PDF
          </a>
          <a
            className="px-3 py-1.5 text-sm rounded bg-gray-900 text-white"
            href={`/api/reports/${r.id}/download.pdf`}
            target="_blank"
            rel="noreferrer"
            title="Descargar PDF"
          >
            Descargar
          </a>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Reportes</h1>
        <div className="flex gap-2">
          <button
            onClick={genJson}
            disabled={busy}
            className={`px-3 py-1.5 text-sm rounded border ${
              busy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {busy ? "Generando…" : "Generar JSON"}
          </button>
          <button
            onClick={genPdf}
            disabled={busy}
            className={`px-3 py-1.5 text-sm rounded bg-gray-900 text-white ${
              busy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {busy ? "Generando…" : "Generar PDF"}
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={exportCsv}
          className="px-3 py-1.5 text-sm rounded border"
        >
          Export Matriz CSV
        </button>
        <button
          onClick={exportPdf}
          className="px-3 py-1.5 text-sm rounded border"
        >
          Export Matriz PDF
        </button>
      </div>

      {loading ? (
        <div>Cargando…</div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border p-6 bg-white">
          <div className="text-lg font-medium">Aún no hay reportes</div>
          <p className="text-sm text-gray-600 mt-1">
            Genera tu primer reporte de cobertura para este proyecto.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => genCoverage("json")}
              disabled={generating}
              className="px-3 py-1.5 text-sm rounded border disabled:opacity-50"
            >
              {generating ? "Generando…" : "Generar JSON"}
            </button>
            <button
              onClick={() => genCoverage("pdf")}
              disabled={generating}
              className="px-3 py-1.5 text-sm rounded bg-gray-900 text-white disabled:opacity-50"
            >
              {generating ? "Generando…" : "Generar PDF"}
            </button>
          </div>
        </div>
      ) : (
        <DataTable columns={columns} rows={items} rowKey={(r) => r.id} />
      )}
    </div>
  );
}
