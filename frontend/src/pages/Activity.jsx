import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import Pagination from "../components/Pagination";
import { useToast } from "../context/ToastContext";

export default function Activity() {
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
  const [entityType, setEntityType] = useState(
    (sp.get("entityType") || "").split(",").filter(Boolean)
  );
  const [action, setAction] = useState(
    (sp.get("action") || "").split(",").filter(Boolean)
  );
  const [from, setFrom] = useState(sp.get("from") || "");
  const [to, setTo] = useState(sp.get("to") || "");

  const [applyBusy, setApplyBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (projectId) qs.set("projectId", projectId);
    if (page > 1) qs.set("page", String(page));
    if (pageSize !== 10) qs.set("pageSize", String(pageSize));
    if (search) qs.set("search", search);
    if (entityType.length) qs.set("entityType", entityType.join(","));
    if (action.length) qs.set("action", action.join(","));
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    setSp(qs, { replace: true });
  }, [projectId, page, pageSize, search, entityType, action, from, to, setSp]);

  const params = useMemo(
    () => ({
      projectId,
      page,
      pageSize,
      search: search || undefined,
      entityType: entityType.length ? entityType.join(",") : undefined,
      action: action.length ? action.join(",") : undefined,
      from: from || undefined,
      to: to || undefined,
      sort: "createdAt",
      order: "desc",
    }),
    [projectId, page, pageSize, search, entityType, action, from, to]
  );

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const { data } = await api.get("/api/activity", { params });
      setRows(data?.data || []);
      setMeta(data?.pagination || { page: 1, totalPages: 1 });
    } catch (e) {
      toast.error(
        e?.response?.data?.message || "No se pudo cargar la actividad"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectId, page, pageSize, search, entityType, action, from, to]);

  const onApply = async () => {
    setApplyBusy(true);
    try {
      setPage(1);
      setSearch(searchInput.trim());
    } finally {
      setTimeout(() => setApplyBusy(false), 250);
    }
  };

  const clearFilters = () => {
    if (applyBusy) return;
    setSearchInput("");
    setSearch("");
    setEntityType([]);
    setAction([]);
    setFrom("");
    setTo("");
    setPage(1);
  };

  const exportCsv = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      const qs = new URLSearchParams({ ...params, format: "csv" });
      window.open(`/api/activity?${qs.toString()}`, "_blank");
    } finally {
      setTimeout(() => setExportBusy(false), 250);
    }
  };

  const ENTITY_TYPES = [
    "PROJECT",
    "REQUIREMENT",
    "TEST",
    "TRACEABILITY",
    "REPORT",
    "MEMBER",
  ];
  const ACTIONS = [
    "CREATE",
    "UPDATE",
    "DELETE",
    "LINK",
    "UNLINK",
    "EXPORT",
    "CLONE",
    "LOGIN",
  ];

  const toggle = (list, setter, val) =>
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);

  const columns = [
    {
      key: "createdAt",
      header: "Fecha",
      className: "w-44",
      render: (r) =>
        r.createdAt ? new Date(r.createdAt).toLocaleString() : "—",
    },
    { key: "entityType", header: "Entidad", className: "w-40" },
    { key: "action", header: "Acción", className: "w-32" },
    { key: "entityId", header: "Entidad ID", className: "w-56" },
    {
      key: "message",
      header: "Mensaje",
      render: (r) => (
        <span className="whitespace-pre-wrap">{r.message || "—"}</span>
      ),
    },
  ];

  const filtersDisabled = loading || applyBusy;

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-semibold">Bitácora de Actividad</h1>
        <div className="flex items-center gap-2">
          <input
            className="border rounded px-3 py-2"
            placeholder="Buscar en mensaje/meta…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            disabled={filtersDisabled}
          />
          <select
            className="border rounded px-3 py-2"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            disabled={filtersDisabled}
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
          <button
            onClick={exportCsv}
            disabled={exportBusy || loading}
            className={`px-3 py-1.5 rounded border ${
              exportBusy ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {exportBusy ? "Exportando…" : "Export CSV"}
          </button>
        </div>
      </div>

      {/* Filtros avanzados */}
      <fieldset
        className="bg-white rounded-xl border p-4 space-y-3"
        disabled={filtersDisabled}
      >
        <div className="flex flex-wrap gap-6">
          <div>
            <div className="font-medium mb-2">Entidad</div>
            <div className="flex gap-3 flex-wrap">
              {ENTITY_TYPES.map((v) => (
                <label key={v} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={entityType.includes(v)}
                    onChange={() => toggle(entityType, setEntityType, v)}
                  />
                  {v}
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="font-medium mb-2">Acción</div>
            <div className="flex gap-3 flex-wrap">
              {ACTIONS.map((v) => (
                <label key={v} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={action.includes(v)}
                    onChange={() => toggle(action, setAction, v)}
                  />
                  {v}
                </label>
              ))}
            </div>
          </div>
          <div>
            <div className="font-medium mb-2">Rango de fechas</div>
            <div className="flex gap-2">
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <span>→</span>
              <input
                type="date"
                className="border rounded px-2 py-1"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
        </div>
      </fieldset>

      {loading ? (
        <div>Cargando…</div>
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            empty="No hay actividad que coincida con los filtros."
            dense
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
    </div>
  );
}
