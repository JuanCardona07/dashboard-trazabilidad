import { useState } from "react";
import Modal from "./Modal";
import { useToast } from "../context/ToastContext";
import api from "../api/client";

export default function ImportCsvModal({
  open,
  onClose,
  projectId,
  resource = "requirements", // "requirements" | "tests"
  onDone,
}) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState("create"); // create | upsert | skip-duplicates
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const clear = () => {
    setFile(null);
    setMode("create");
    setResult(null);
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (!file) {
      toast.error("Selecciona un archivo CSV");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("projectId", projectId);
      fd.append("mode", mode);
      // Endpoint sugerido. Ajusta si tu backend usa otra ruta:
      const { data } = await api.post(`/api/${resource}/bulk/import`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setResult(data);
      toast.success("Importación procesada");
      onDone?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Error importando CSV");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        clear();
        onClose?.();
      }}
      title={`Importar CSV — ${
        resource === "tests" ? "Pruebas" : "Requisitos"
      }`}
      footer={
        <div className="flex items-center justify-between">
          <div className="text-xs text-gray-500">
            Formato esperado: cabeceras válidas según el recurso.
          </div>
          <div className="flex gap-2">
            <button
              className="px-3 py-1.5 rounded border"
              onClick={() => {
                clear();
                onClose?.();
              }}
              disabled={busy}
            >
              Cerrar
            </button>
            <button
              className={`px-3 py-1.5 rounded bg-gray-900 text-white ${
                busy ? "opacity-60 cursor-not-allowed" : ""
              }`}
              onClick={submit}
              disabled={busy || !file}
            >
              {busy ? "Importando…" : "Importar"}
            </button>
          </div>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Archivo CSV</label>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Modo</label>
          <select
            className="border rounded px-3 py-2"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            disabled={busy}
          >
            <option value="create">Crear nuevos</option>
            <option value="upsert">Upsert (crear/actualizar)</option>
            <option value="skip-duplicates">Omitir duplicados</option>
          </select>
        </div>

        {result && (
          <div className="rounded border bg-gray-50 p-3 text-sm">
            <div className="font-medium mb-1">Resumen</div>
            <pre className="whitespace-pre-wrap text-xs">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}
      </form>
    </Modal>
  );
}
