import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import ExportColumnsModal from "../components/ExportColumnsModal";
import ImportCsvModal from "../components/ImportCsvModal";
import Pagination from "../components/Pagination";
import { useToast } from "../context/ToastContext";
import useSSE from "../hooks/useSSE";

const STATUSES = ["PENDING", "PASSED", "FAILED", "SKIPPED"];

export default function Tests() {
  const { id: projectIdFromParams } = useParams();
  const [sp, setSp] = useSearchParams();
  const projectId = projectIdFromParams || sp.get("projectId");
  const toast = useToast();

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(Number(sp.get("page") || 1));
  const [pageSize, setPageSize] = useState(Number(sp.get("pageSize") || 10));
  const [searchInput, setSearchInput] = useState(sp.get("search") || "");
  const [search, setSearch] = useState(sp.get("search") || "");

  const [selStatuses, setSelStatuses] = useState(
    (sp.get("statuses") || "").split(",").filter(Boolean)
  );
  const [createdFrom, setCreatedFrom] = useState(sp.get("createdFrom") || "");
  const [createdTo, setCreatedTo] = useState(sp.get("createdTo") || "");
  const [updatedFrom, setUpdatedFrom] = useState(sp.get("updatedFrom") || "");
  const [updatedTo, setUpdatedTo] = useState(sp.get("updatedTo") || "");

  const [selected, setSelected] = useState(() => new Set());

  const [applyBusy, setApplyBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState("");

  const [openImport, setOpenImport] = useState(false);
  const [openExportCols, setOpenExportCols] = useState(false);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (projectId) qs.set("projectId", projectId);
    if (page > 1) qs.set("page", String(page));
    if (pageSize !== 10) qs.set("pageSize", String(pageSize));
    if (search) qs.set("search", search);
    if (selStatuses.length) qs.set("statuses", selStatuses.join(","));
    if (createdFrom) qs.set("createdFrom", createdFrom);
    if (createdTo) qs.set("createdTo", createdTo);
    if (updatedFrom) qs.set("updatedFrom", updatedFrom);
    if (updatedTo) qs.set("updatedTo", updatedTo);
    setSp(qs, { replace: true });
  }, [
    projectId,
    page,
    pageSize,
    search,
    selStatuses,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
    setSp,
  ]);

  const params = useMemo(
    () => ({
      projectId,
      page,
      pageSize,
      search: search || undefined,
      statuses: selStatuses.length ? selStatuses.join(",") : undefined,
      createdFrom: createdFrom || undefined,
      createdTo: createdTo || undefined,
      updatedFrom: updatedFrom || undefined,
      updatedTo: updatedTo || undefined,
      sort: "updatedAt",
      order: "desc",
    }),
    [
      projectId,
      page,
      pageSize,
      search,
      selStatuses,
      createdFrom,
      createdTo,
      updatedFrom,
      updatedTo,
    ]
  );

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const { data } = await api.get("/api/tests", { params });
      setRows(data?.data || []);
      setMeta(data?.pagination || { page: 1, totalPages: 1 });
      setSelected(new Set());
    } catch (e) {
      toast.error(
        e?.response?.data?.message || "No se pudieron cargar las pruebas"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [
    projectId,
    page,
    pageSize,
    search,
    selStatuses,
    createdFrom,
    createdTo,
    updatedFrom,
    updatedTo,
  ]);

  const reloadTimerRef = useRef(null);
  const scheduleReload = (delay = 500) => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      load();
      reloadTimerRef.current = null;
    }, delay);
  };
  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, []);

  useSSE({
    url: "/api/events/stream",
    params: { projectId },
    enabled: Boolean(projectId),
    withCredentials: true,
    namedEvents: [
      "hello",
      "ping",
      "test_created",
      "test_updated",
      "test_deleted",
      "test_restored",
      "test_failed",
      "requirement_critical",
    ],
    onEvent: (type, payload) => {
      if (payload?.projectId && payload.projectId !== projectId) return;

      switch (type) {
        case "test_created":
          toast.info(`➕ Nueva prueba: ${payload?.name || payload?.id || ""}`);
          scheduleReload(350);
          break;
        case "test_updated":
        case "test_deleted":
        case "test_restored":
          scheduleReload(350);
          break;
        case "test_failed":
          toast.error(`❌ Test FAILED: ${payload?.name || payload?.id || ""}`);
          scheduleReload(350);
          break;
        case "requirement_critical":
          toast.error(`⚠️ CRITICAL en requisito: ${payload?.code || payload?.id}`);
          break;
        default:
          break;
      }
    },
  });

  const onApply = async () => {
    setApplyBusy(true);
    try {
      setPage(1);
      setSearch(searchInput.trim());
    } finally {
      setTimeout(() => setApplyBusy(false), 250);
    }
  };

  const toggle = (v) =>
    setSelStatuses((arr) =>
      arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]
    );

  const clearFilters = () => {
    if (applyBusy) return;
    setSearchInput("");
    setSearch("");
    setSelStatuses([]);
    setCreatedFrom("");
    setCreatedTo("");
    setUpdatedFrom("");
    setUpdatedTo("");
    setPage(1);
  };

  const toggleRow = (id, checked) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const toggleAll = (checked) => {
    if (!checked) setSelected(new Set());
    else setSelected(new Set(rows.map((r) => r.id)));
  };

  const doBulk = async (op, value) => {
    const ids = Array.from(selected);
    if (ids.length === 0 || bulkBusy) return;

    if (op === "delete") {
      const ok = confirm(
        `¿Eliminar ${ids.length} prueba(s)? Esta acción es irreversible.`
      );
      if (!ok) return;
    }

    setBulkBusy(op);
    try {
      await api.post("/api/tests/bulk", { projectId, op, value, ids });
      toast.success("Acción masiva aplicada");
      await load();
    } catch (e) {
      toast.error(
        e?.response?.data?.message || "No se pudo ejecutar la acción masiva"
      );
    } finally {
      setBulkBusy("");
    }
  };

  const exportCsvQuick = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      const qs = new URLSearchParams({ ...params, format: "csv" });
      window.open(`/api/tests?${qs.toString()}`, "_blank");
    } finally {
      setTimeout(() => setExportBusy(false), 250);
    }
  };

  const columns = [
    { key: "name", header: "Nombre", className: "w-1/3 font-medium" },
    { key: "status", header: "Estado", className: "w-32" },
    {
      key: "updatedAt",
      header: "Actualizado",
      className: "w-40",
      render: (r) =>
        r.updatedAt ? new Date(r.updatedAt).toLocaleString() : "—",
    },
  ];

  const filtersDisabled = loading || applyBusy || !!bulkBusy;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-semibold">Pruebas</h1>
        <div className="flex items-center gap-2">
          <input
            className="border rounded px-3 py-2"
            placeholder="Buscar por nombre/descripción…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            disabled={filtersDisabled}
          />
          <select
            className="border rounded px-3 py-2"
            value={pageSize}
            disabled={filtersDisabled}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>

          <button
            onClick={onApply}
            disabled={filtersDisabled}
            className={`px-3 py-1.5 rounded border ${
              applyBusy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {applyBusy ? "Aplicando…" : "Aplicar"}
          </button>
          <button
            onClick={clearFilters}
            disabled={filtersDisabled}
            className={`px-3 py-1.5 rounded border ${
              filtersDisabled ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            Limpiar
          </button>

          {/* Import / Export */}
          <button
            onClick={() => setOpenImport(true)}
            className="px-3 py-1.5 rounded border"
          >
            Importar CSV
          </button>
          <button
            onClick={exportCsvQuick}
            disabled={exportBusy || loading}
            className={`px-3 py-1.5 rounded border ${
              exportBusy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {exportBusy ? "Exportando…" : "Export CSV"}
          </button>
          <button
            onClick={() => setOpenExportCols(true)}
            className="px-3 py-1.5 rounded border"
          >
            Export (columnas…)
          </button>
        </div>
      </div>

      <fieldset
        className="bg-white rounded-xl border p-4 space-y-3"
        disabled={filtersDisabled}
      >
        <div className="flex flex-wrap gap-6">
          <div>
            <div className="font-medium mb-2">Estado</div>
            <div className="flex gap-3 flex-wrap">
              {STATUSES.map((s) => (
                <label key={s} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selStatuses.includes(s)}
                    onChange={() => toggle(s)}
                  />
                  {s}
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="font-medium mb-2">Creación</div>
            <div className="flex gap-2">
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={createdFrom}
                onChange={(e) => setCreatedFrom(e.target.value)}
              />
              <span>→</span>
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={createdTo}
                onChange={(e) => setCreatedTo(e.target.value)}
              />
            </div>
          </div>
          <div>
            <div className="font-medium mb-2">Actualización</div>
            <div className="flex gap-2">
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={updatedFrom}
                onChange={(e) => setUpdatedFrom(e.target.value)}
              />
              <span>→</span>
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={updatedTo}
                onChange={(e) => setUpdatedTo(e.target.value)}
              />
            </div>
          </div>
        </div>
      </fieldset>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border rounded-xl bg-white p-3">
          <div className="text-sm text-gray-600 mr-2" aria-live="polite">
            {selected.size} seleccionados
          </div>

          <div className="flex items-center gap-2">
            <label className="text-sm">Estado:</label>
            <select
              className="border rounded px-2 py-1"
              defaultValue=""
              disabled={!!bulkBusy}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                doBulk("status", v);
                e.target.value = "";
              }}
            >
              <option value="">— Cambiar estado —</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => doBulk("delete")}
            disabled={!!bulkBusy}
            className={`px-3 py-1.5 rounded border text-red-600 border-red-300 ml-auto ${
              bulkBusy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {bulkBusy === "delete" ? "Eliminando…" : "Eliminar seleccionados"}
          </button>
        </div>
      )}

      {loading ? (
        <div>Cargando…</div>
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            empty="No hay pruebas que coincidan con los filtros."
            dense
            selectable
            selectedIds={selected}
            onToggleRow={toggleRow}
            onToggleAll={toggleAll}
          />
          <div className="mt-3">
            <Pagination
              page={meta?.page || 1}
              totalPages={meta?.totalPages || 1}
              onChange={(p) => setPage(p)}
            />
          </div>
        </>
      )}

      {/* Modales */}
      <ImportCsvModal
        open={openImport}
        onClose={() => setOpenImport(false)}
        projectId={projectId}
        resource="tests"
        onDone={load}
      />
      <ExportColumnsModal
        open={openExportCols}
        onClose={() => setOpenExportCols(false)}
        projectId={projectId}
        resource="tests"
        params={params}
      />
    </div>
  );
}
