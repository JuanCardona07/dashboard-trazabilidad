import { useEffect, useRef, useState, useMemo } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import { useToast } from "../context/ToastContext";
import LinkModal from "../components/LinkModal";
import CoverageByStatusD3 from "../components/charts/CoverageByStatusD3";
import { exportMatrixPdf } from "../utils/pdf";

export default function Matrix() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const projectId = id || search.get("projectId");

  const toast = useToast();

  const [matrix, setMatrix] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [openLink, setOpenLink] = useState(false);

  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [{ data: m }, { data: k }] = await Promise.all([
        api.get(`/api/traceability/matrix`, { params: { projectId } }),
        api.get(`/api/metrics/coverage`, { params: { projectId } }),
      ]);
      setMatrix(m.data);
      setMetrics(k.data);
    } catch (e) {
      setErr("No se pudo cargar la matriz");
      toast.error("No se pudo cargar la matriz");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) load();
  }, [projectId]);

  const headers = matrix?.headers || [];
  const rows = matrix?.rows || [];
  const totals = metrics?.totals;
  const projectName = matrix?.projectName || matrix?.project?.name || "";

  const miDataDeCobertura = useMemo(() => {
    const t = totals;
    if (!t) return [];

    const requirements = Number(t.requirements) || 0;
    const coveragePercent = Number(t.coveragePercent) || 0;
    const passedCoveragePercent = Number(t.passedCoveragePercent) || 0;

    if (requirements <= 0) return [];
    const covered = Math.round((coveragePercent / 100) * requirements);
    const passed = Math.round((passedCoveragePercent / 100) * requirements);
    const coveredNotPassed = Math.max(covered - passed, 0);
    const notCovered = Math.max(requirements - covered, 0);

    return [
      { status: "PASSED", value: passed },
      { status: "COVERED", value: coveredNotPassed },
      { status: "NO_COVERAGE", value: notCovered },
    ];
  }, [totals]);

  const exportCsv = () => {
    toast.info("Exportando CSV…");
    window.open(
      `/api/reports/export/matrix.csv?projectId=${projectId}`,
      "_blank"
    );
  };
  const exportPdf = () => {
    toast.info("Generando PDF…");
    window.open(
      `/api/reports/export/matrix.pdf?projectId=${projectId}`,
      "_blank"
    );
  };

  const onPickCsv = () => {
    fileInputRef.current?.click();
  };

  const onFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const form = new FormData();
      form.append("projectId", projectId);
      form.append("file", file, file.name);

      await api.post("/api/traceability/import", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      toast.success("CSV importado correctamente");
      await load();
    } catch (err) {
      const msg = err?.response?.data?.message || "Error importando CSV";
      toast.error(msg);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const columns = [
    {
      key: "req",
      header: "Requisito",
      className: "w-72 sticky left-0 z-10 bg-white",
      render: (r) => (
        <span className="whitespace-pre-wrap">
          {r.requirement.code} — {r.requirement.title}
        </span>
      ),
    },
    ...headers.map((h, idx) => ({
      key: `t${idx}`,
      header: h.name,
      className: "text-center",
      render: (r) =>
        r.coverage[idx] ? (
          <span className="inline-block w-full text-center bg-emerald-50">
            ✔
          </span>
        ) : (
          <span className="inline-block w-full text-center">–</span>
        ),
    })),
  ];

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Matriz de Trazabilidad</h1>
        <div className="flex gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={onFileChange}
          />
          <button
            onClick={() => setOpenLink(true)}
            className="px-3 py-1.5 text-sm rounded border"
          >
            Vincular
          </button>
          <button
            onClick={onPickCsv}
            disabled={importing}
            className="px-3 py-1.5 text-sm rounded border disabled:opacity-50"
          >
            {importing ? "Importando…" : "Importar CSV"}
          </button>
          <button
            onClick={exportCsv}
            className="px-3 py-1.5 text-sm rounded border"
          >
            Export CSV
          </button>
          <button
            onClick={exportPdf}
            className="px-3 py-1.5 text-sm rounded bg-gray-900 text-white"
          >
            Export PDF
          </button>

          <button
            onClick={() => {
              if (!matrix) return;
              const headersForPdf = [
                "Requisito",
                ...matrix.headers.map((h) => h.name),
              ];
              const rowsForPdf = matrix.rows.map((r) => [
                `${r.requirement.code} — ${r.requirement.title}`,
                ...r.coverage.map((v) => (v ? "✔" : "–")),
              ]);
              exportMatrixPdf({
                projectName: projectName || projectId,
                headers: headersForPdf,
                rows: rowsForPdf,
              });
            }}
            className="px-3 py-1.5 rounded border"
            disabled={!matrix}
          >
            Export PDF (jsPDF)
          </button>
        </div>
      </div>

      {loading ? (
        <div>Cargando…</div>
      ) : err ? (
        <div className="text-red-600">{err}</div>
      ) : (
        <>
          {totals && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricCard title="Requisitos" value={totals.requirements} />
                <MetricCard
                  title="Con enlaces"
                  value={totals.requirementsWithLinks}
                />
                <MetricCard
                  title="Cobertura"
                  value={`${totals.coveragePercent}%`}
                />
                <MetricCard
                  title="Cobertura PASSED"
                  value={`${totals.passedCoveragePercent}%`}
                />
              </div>

              {miDataDeCobertura.length > 0 && (
                <div className="mt-4">
                  <CoverageByStatusD3
                    data={miDataDeCobertura}
                    width={760}
                    height={300}
                  />
                </div>
              )}
            </>
          )}

          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.requirement.id}
            empty="Sin datos"
          />
        </>
      )}

      <LinkModal
        open={openLink}
        onClose={() => setOpenLink(false)}
        projectId={projectId}
        onDone={load}
      />
    </div>
  );
}

function MetricCard({ title, value }) {
  return (
    <div className="border rounded-xl p-4 bg-white">
      <div className="text-xs text-gray-500">{title}</div>
      <div className="text-xl font-semibold">{value}</div>
    </div>
  );
}
