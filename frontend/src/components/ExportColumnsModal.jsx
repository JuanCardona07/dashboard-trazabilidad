import { useEffect, useState } from "react";
import Modal from "./Modal";
import { useToast } from "../context/ToastContext";
import api from "../api/client";

const REQ_COLUMNS = [
  { key: "code", label: "Código", def: true },
  { key: "title", label: "Título", def: true },
  { key: "description", label: "Descripción" },
  { key: "priority", label: "Prioridad", def: true },
  { key: "status", label: "Estado", def: true },
  { key: "createdAt", label: "Creado" },
  { key: "updatedAt", label: "Actualizado", def: true },
];

const TEST_COLUMNS = [
  { key: "name", label: "Nombre", def: true },
  { key: "description", label: "Descripción" },
  { key: "testType", label: "Tipo de prueba", def: true },
  { key: "status", label: "Estado", def: true },
  { key: "createdAt", label: "Creado" },
  { key: "updatedAt", label: "Actualizado", def: true },
];

export default function ExportColumnsModal({
  open,
  onClose,
  projectId,
  resource, // "requirements" | "tests"
  // params: objeto de filtros/orden/paginación actuales (para forward)
  params = {},
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const COLUMNS = resource === "requirements" ? REQ_COLUMNS : TEST_COLUMNS;
  const [sel, setSel] = useState(
    () => new Set(COLUMNS.filter((c) => c.def).map((c) => c.key))
  );

  useEffect(() => {
    if (!open) {
      setSel(new Set(COLUMNS.filter((c) => c.def).map((c) => c.key)));
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resource]);

  const toggle = (k) => {
    setSel((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  const exportNow = async () => {
    if (!projectId || sel.size === 0) {
      toast.error("Selecciona al menos una columna");
      return;
    }
    setBusy(true);
    try {
      const qs = new URLSearchParams({
        ...Object.fromEntries(
          Object.entries(params).filter(([, v]) => v != null && v !== "")
        ),
        projectId,
        format: "csv",
        columns: Array.from(sel).join(","),
      });
      // endpoint extendido
      const url = `/api/bulk/${resource}/export?${qs.toString()}`;
      window.open(url, "_blank");
      onClose?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose?.()}
      title={`Exportar columnas — ${
        resource === "requirements" ? "Requisitos" : "Pruebas"
      }`}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            className="px-3 py-1.5 rounded border"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            onClick={exportNow}
            className={`px-3 py-1.5 rounded bg-gray-900 text-white ${
              busy ? "opacity-60 cursor-not-allowed" : ""
            }`}
            disabled={busy}
          >
            {busy ? "Exportando…" : "Exportar CSV"}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {COLUMNS.map((c) => (
          <label key={c.key} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={sel.has(c.key)}
              onChange={() => toggle(c.key)}
              disabled={busy}
            />
            {c.label}
          </label>
        ))}
      </div>
    </Modal>
  );
}
