import { useEffect, useState } from "react";
import Modal from "./Modal";
import { useToast } from "../context/ToastContext";

const DEFAULT_COLUMNS = {
  requirements: [
    { key: "code", label: "Código", def: true },
    { key: "title", label: "Título", def: true },
    { key: "description", label: "Descripción" },
    { key: "priority", label: "Prioridad", def: true },
    { key: "status", label: "Estado", def: true },
    { key: "createdAt", label: "Creado" },
    { key: "updatedAt", label: "Actualizado", def: true },
  ],
  tests: [
    { key: "name", label: "Nombre", def: true },
    { key: "description", label: "Descripción" },
    { key: "testType", label: "Tipo de prueba", def: true },
    { key: "status", label: "Estado", def: true },
    { key: "createdAt", label: "Creado" },
    { key: "updatedAt", label: "Actualizado", def: true },
  ],
};

export default function ExportCsvModal({
  open,
  onClose,
  projectId,
  resource = "requirements",
  params = {},
}) {
  const toast = useToast();
  const [cols, setCols] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCols(DEFAULT_COLUMNS[resource] || []);
  }, [resource]);

  const toggle = (key) => {
    setCols((prev) =>
      prev.map((c) => (c.key === key ? { ...c, def: !c.def } : c))
    );
  };

  const exportNow = () => {
    const selected = cols.filter((c) => c.def).map((c) => c.key);
    if (selected.length === 0) {
      toast.error("Selecciona al menos una columna");
      return;
    }
    setBusy(true);
    try {
      // Construimos QS con filtros + format=csv + columns
      const qs = new URLSearchParams({
        ...Object.fromEntries(
          Object.entries(params).map(([k, v]) => [k, String(v)])
        ),
        projectId,
        format: "csv",
        columns: selected.join(","),
      });

      window.open(`/api/${resource}?${qs.toString()}`, "_blank");
      toast.info("Generando export…");
      onClose?.();
    } finally {
      setTimeout(() => setBusy(false), 200);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Exportar CSV — ${
        resource === "tests" ? "Pruebas" : "Requisitos"
      }`}
      footer={
        <div className="flex gap-2 justify-end">
          <button
            className="px-3 py-1.5 rounded border"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            className={`px-3 py-1.5 rounded bg-gray-900 text-white ${
              busy ? "opacity-60 cursor-not-allowed" : ""
            }`}
            onClick={exportNow}
            disabled={busy}
          >
            {busy ? "Exportando…" : "Exportar CSV"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="text-sm text-gray-600">
          Elige las columnas a incluir en el CSV.
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {cols.map((c) => (
            <label key={c.key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!c.def}
                onChange={() => toggle(c.key)}
              />
              {c.label}
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}
