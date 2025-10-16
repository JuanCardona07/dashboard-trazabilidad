import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import LinkModal from "../components/LinkModal";
import CoverageByStatusD3 from "../components/charts/CoverageByStatusD3";
import { useToast } from "../context/ToastContext";
import useSSE from "../hooks/useSSE";
import { exportAdHocPdf } from "../utils/exportAdHocPdf";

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

  const reloadTimerRef = useRef(null);
  const scheduleReload = (delay = 500) => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      load();
      reloadTimerRef.current = null;
    }, delay);
  };

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const [{ data: m }, { data: k }] = await Promise.all([
        api.get(`/api/traceability/matrix`, { params: { projectId } }),
        api.get(`/api/metrics/coverage`, { params: { projectId } }),
      ]);
      setMatrix(m.data);
      setMetrics(k.data);
      setErr("");
    } catch (e) {
      setErr("No se pudo cargar la matriz");
      toast.error("No se pudo cargar la matriz");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) load();
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, [projectId]);

  useSSE({
    url: "/api/events/stream",
    params: { projectId },
    enabled: Boolean(projectId),
    withCredentials: true,
    namedEvents: [
      "hello",
      "ping",
      "test_failed",
      "requirement_critical",
      "traceability_linked",
      "traceability_unlinked",
      "report_pdf_ready",
    ],
    onEvent: (type, data) => {
      if (type === "test_failed") {
        toast.warn(`❌ Test FAILED: ${data?.name || data?.id || "desconocido"}`);
        scheduleReload(600);
      }
      if (type === "requirement_critical") {
        const label = data?.code || data?.id || "Requisito";
        toast.error(`⚠️ CRITICAL: ${label}`);
        scheduleReload(600);
      }
      if (type === "traceability_linked") {
        toast.success("🔗 Enlace de trazabilidad creado");
        scheduleReload(400);
      }
      if (type === "traceability_unlinked") {
        toast.info("🧹 Enlace de trazabilidad eliminado");
        scheduleReload(400);
      }
      if (type === "report_pdf_ready") {
        toast.success("📄 Reporte PDF generado");
      }
    },
    onMessage: () => {},
    onError: () => {},
  });

  const headers = matrix?.headers || [];
  const rows = matrix?.rows || [];
  const totals = metrics?.totals;

  const [quickFilter, setQuickFilter] = useState(null);

  const onSliceClick = (status) => {
    setQuickFilter((prev) => (prev === status ? null : status));
  };


  const rowMatchesQuick = (row) => {
    if (!quickFilter) return true;

    const cov = row.coverage || [];

    if (quickFilter === "NO_COVERAGE") {
      return cov.every((v) => v === 0);
    }

    let hasAny = false;
    let hasPassed = false;
    for (let i = 0; i < cov.length; i++) {
      if (cov[i]) {
        hasAny = true;
        if ((headers[i]?.status || "") === "PASSED") {
          hasPassed = true;
        }
      }
    }

    if (quickFilter === "PASSED") return hasPassed;
    if (quickFilter === "COVERED") return hasAny && !hasPassed;
    return true;
  };

  const filteredRows = useMemo(() => {
    return (rows || []).filter(rowMatchesQuick);
  }, [rows, quickFilter, headers]);

  const donutWrapRef = useRef(null);

  const exportAdHoc = async () => {
    const svg = donutWrapRef.current?.querySelector("svg");
    if (!svg) {
      toast.error("No se encontró el gráfico para exportar");
      return;
    }
    try {
      await exportAdHocPdf({
        title: `Cobertura — Proyecto ${projectId}`,
        metrics,
        donutSvg: svg,
        fileName: `coverage_${projectId}.pdf`,
      });
      toast.success("PDF generado");
    } catch (e) {
      toast.error("No se pudo generar el PDF");
    }
  };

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
                <div className="mt-4" ref={donutWrapRef}>
                  <CoverageByStatusD3
                    data={miDataDeCobertura}
                    width={760}
                    height={300}
                    onSliceClick={onSliceClick}
                  />
                  {quickFilter && (
                    <div className="mt-2 text-sm">
                      Filtro rápido activo: <b>{quickFilter}</b>{" "}
                      <button
                        className="underline"
                        onClick={() => setQuickFilter(null)}
                      >
                        (quitar)
                      </button>
                    </div>
                  )}
                  <div className="mt-2">
                    <button
                      onClick={exportAdHoc}
                      className="px-3 py-1.5 text-sm rounded border"
                    >
                      Export ad-hoc (PDF)
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <DataTable
            columns={columns}
            rows={filteredRows}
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
