import { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

export default function LinkModal({ open, onClose, projectId, onDone }) {
  const toast = useToast();
  const [requirements, setRequirements] = useState([]);
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState("link"); // "link" | "unlink"
  const [selectedReqIds, setSelectedReqIds] = useState([]);
  const [selectedTestIds, setSelectedTestIds] = useState([]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      api.get("/api/requirements", {
        params: { projectId, pageSize: 1000, sort: "createdAt", order: "asc" },
      }),
      api.get("/api/tests", {
        params: { projectId, pageSize: 1000, sort: "createdAt", order: "asc" },
      }),
    ])
      .then(([r, t]) => {
        const reqs = r.data?.data || r.data || [];
        const tes = t.data?.data || t.data || [];
        setRequirements(reqs);
        setTests(tes);
        setSelectedReqIds(reqs[0]?.id ? [reqs[0].id] : []);
        setSelectedTestIds(tes[0]?.id ? [tes[0].id] : []);
      })
      .catch(() => toast.error("No se pudo cargar info para vincular"))
      .finally(() => setLoading(false));
  }, [open, projectId, toast]);

  const canSubmit = selectedReqIds.length > 0 && selectedTestIds.length > 0;

  const pairs = useMemo(() => {
    const out = [];
    for (const r of selectedReqIds) {
      for (const t of selectedTestIds) {
        out.push({ requirementId: r, testId: t });
      }
    }
    return out;
  }, [selectedReqIds, selectedTestIds]);

  const toggle = (arr, setArr, id) => {
    setArr(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  };

  const submit = async (e) => {
    e?.preventDefault?.();
    if (!canSubmit) return;
    try {
      if (mode === "link") {
        const { data } = await api.post("/api/traceability/bulk-link", {
          projectId,
          pairs,
        });
        toast.success(
          `Vinculado: +${data.inserted}${
            data.skipped ? ` (omitidos duplicados: ${data.skipped})` : ""
          }${data.invalid ? ` (inválidos: ${data.invalid})` : ""}`
        );
      } else {
        const { data } = await api.post("/api/traceability/bulk-unlink", {
          projectId,
          pairs,
        });
        toast.success(`Desvinculados: ${data.deleted}`);
      }
      onDone?.();
      onClose?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Operación fallida");
    }
  };

  const selectAllReqs = () => setSelectedReqIds(requirements.map((r) => r.id));
  const clearReqs = () => setSelectedReqIds([]);
  const selectAllTests = () => setSelectedTestIds(tests.map((t) => t.id));
  const clearTests = () => setSelectedTestIds([]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Vincular / Desvincular Requirement ↔ Test"
      footer={
        <div className="flex items-center justify-between">
          <div className="text-xs text-gray-500">
            {mode === "link"
              ? "Creará los enlaces que no existan (omite duplicados)."
              : "Eliminará los enlaces existentes para los pares seleccionados."}
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded border">
              Cancelar
            </button>
            <button
              onClick={submit}
              disabled={!canSubmit}
              className="px-3 py-1.5 rounded bg-gray-900 text-white disabled:opacity-50"
            >
              {mode === "link" ? "Vincular selección" : "Desvincular selección"}
            </button>
          </div>
        </div>
      }
    >
      {loading ? (
        <div>Cargando…</div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              className={`px-3 py-1.5 rounded border text-sm ${
                mode === "link" ? "bg-emerald-50 border-emerald-300" : ""
              }`}
              onClick={() => setMode("link")}
            >
              Vincular
            </button>
            <button
              type="button"
              className={`px-3 py-1.5 rounded border text-sm ${
                mode === "unlink" ? "bg-red-50 border-red-300" : ""
              }`}
              onClick={() => setMode("unlink")}
            >
              Desvincular
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Requisitos */}
            <div className="border rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="font-medium text-sm">Requisitos</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAllReqs}
                    className="text-xs underline"
                  >
                    seleccionar todo
                  </button>
                  <button
                    type="button"
                    onClick={clearReqs}
                    className="text-xs underline"
                  >
                    limpiar
                  </button>
                </div>
              </div>
              <div className="max-h-64 overflow-auto space-y-1">
                {requirements.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedReqIds.includes(r.id)}
                      onChange={() =>
                        toggle(selectedReqIds, setSelectedReqIds, r.id)
                      }
                    />
                    <span className="truncate">
                      {r.code} — {r.title}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Pruebas */}
            <div className="border rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="font-medium text-sm">Pruebas</div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAllTests}
                    className="text-xs underline"
                  >
                    seleccionar todo
                  </button>
                  <button
                    type="button"
                    onClick={clearTests}
                    className="text-xs underline"
                  >
                    limpiar
                  </button>
                </div>
              </div>
              <div className="max-h-64 overflow-auto space-y-1">
                {tests.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedTestIds.includes(t.id)}
                      onChange={() =>
                        toggle(selectedTestIds, setSelectedTestIds, t.id)
                      }
                    />
                    <span className="truncate">{t.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="text-xs text-gray-500">
            Pares a procesar: <b>{pairs.length}</b>
          </div>
        </form>
      )}
    </Modal>
  );
}
