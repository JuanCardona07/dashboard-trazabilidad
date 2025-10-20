import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import DataTable from "../components/DataTable";
import EmailVerifyBanner from "../components/EmailVerifyBanner";
import Pagination from "../components/Pagination";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export default function Projects() {
  const { user } = useAuth();
  const toast = useToast();

  // tabla / datos
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  // filtros
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  // formulario (crear/editar)
  const [form, setForm] = useState({ name: "", description: "" });
  const [editingId, setEditingId] = useState(null);
  const nameInputRef = useRef(null);

  const canManage = (p) =>
    user && (user.role === "ADMIN" || p.createdById === user.id);

  const load = async () => {
    setLoading(true);
    try {
      const params = {
        page,
        ...(pageSize > 0 ? { pageSize } : {}),
        search: search || undefined,
      };

      const { data } = await api.get("/projects", { params });

      const rows = Array.isArray(data?.data) ? data.data : [];
      const pg = data?.pagination ?? null;

      setItems(rows);
      setPagination(pg);
    } catch (err) {
      const status = err?.response?.status;
      if (status && status >= 400) {
        toast.error("No se pudieron cargar los proyectos");
      } else {
        toast.error("Error de conexión al cargar proyectos");
      }
    } finally {
      setLoading(false);
    }
  };

  const onApplyFilters = () => {
    setPage(1);
    setSearch(searchInput.trim());
  };

  useEffect(() => {
    load();
  }, [page, pageSize, search]);

  // Guardar (crear o actualizar)
  const saveProject = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await api.patch(`/projects/${editingId}`, form);
        toast.success("Proyecto actualizado");
      } else {
        await api.post("/projects", form);
        toast.success("Proyecto creado");
      }

      // reset form y recargar
      setForm({ name: "", description: "" });
      setEditingId(null);
      setPage(1);
      load();
    } catch (e2) {
      toast.error(
        e2?.response?.data?.message || "No se pudo guardar el proyecto"
      );
    }
  };

  const startEdit = (p) => {
    setEditingId(p.id);
    setForm({ name: p.name || "", description: p.description || "" });
    setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm({ name: "", description: "" });
  };

  const removeProject = async (id) => {
    if (!confirm("¿Eliminar este proyecto? Esta acción no se puede deshacer."))
      return;
    try {
      await api.delete(`/projects/${id}`);
      setItems((prev) => prev.filter((p) => p.id !== id));
      toast.success("Proyecto eliminado");
    } catch (e) {
      toast.error(e?.response?.data?.message || "No se pudo eliminar");
    }
  };

  const cyclePageSize = () => {
    const sizes = [10, 20, 50, 0];
    const idx = sizes.indexOf(pageSize);
    const next = sizes[(idx + 1) % sizes.length];
    setPageSize(next);
    setPage(1);
  };

  const columns = [
    { key: "name", header: "Nombre", className: "w-1/4 font-medium" },
    { key: "description", header: "Descripción" },
    {
      key: "createdAt",
      header: "Creado",
      className: "w-40",
      render: (p) =>
        p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—",
    },
    {
      key: "actions",
      header: "Acciones",
      className: "w-80",
      render: (p) => (
        <div className="flex flex-wrap gap-2">
          <Link
            to={`/projects/${p.id}/matrix`}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white"
          >
            Matriz
          </Link>
          <Link
            to={`/projects/${p.id}/requirements`}
            className="px-3 py-1.5 text-sm rounded border"
          >
            Requisitos
          </Link>

          {canManage(p) && (
            <>
              <button
                onClick={() => startEdit(p)}
                className="px-3 py-1.5 text-sm rounded border"
              >
                Editar
              </button>
              <button
                onClick={() => removeProject(p.id)}
                className="px-3 py-1.5 text-sm rounded border text-red-600 border-red-300"
              >
                Borrar
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const EmptyState = () => (
    <div className="border rounded-2xl p-10 text-center bg-white">
      <h2 className="text-xl font-semibold mb-1">Aún no hay proyectos</h2>
      <p className="text-gray-600 mb-4">
        Crea tu primer proyecto para comenzar a gestionar requisitos y pruebas.
      </p>
      <button
        onClick={() => nameInputRef.current?.focus()}
        className="px-4 py-2 bg-gray-900 text-white rounded"
      >
        Crear mi primer proyecto
      </button>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">Proyectos</h1>
        <EmailVerifyBanner />
        <div className="flex items-center gap-2">
          <input
            className="border rounded px-3 py-2"
            placeholder="Buscar…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />

          <button
            type="button"
            onClick={cyclePageSize}
            className="border rounded px-3 py-1.5 text-sm"
            title="Cambiar cantidad por página"
          >
            {pageSize === 0 ? "Mostrar: todo" : `Mostrar: ${pageSize}`}
          </button>

          <button
            onClick={onApplyFilters}
            className="px-3 py-1.5 rounded border"
          >
            Aplicar
          </button>
        </div>
      </div>

      <form
        onSubmit={saveProject}
        className="bg-white p-4 rounded-xl border space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-medium">
            {editingId ? "Editar proyecto" : "Crear proyecto"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="text-sm underline"
            >
              Cancelar edición
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            ref={nameInputRef}
            className="border rounded px-3 py-2"
            placeholder="Nombre"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            className="border rounded px-3 py-2"
            placeholder="Descripción"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div className="flex gap-2">
          <button className="px-4 py-2 bg-gray-900 text-white rounded">
            {editingId ? "Guardar cambios" : "Crear"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={cancelEdit}
              className="px-4 py-2 border rounded"
            >
              Cancelar
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-gray-600">
          <svg
            className="animate-spin h-6 w-6 mr-3"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            ></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 018 8h-4l3 3-3 3h4a8 8 0 01-8 8v-4l-3 3 3 3v-4a8 8 0 01-8-8z"
            />
          </svg>
          <span>Cargando proyectos…</span>
        </div>
      ) : items.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          <DataTable columns={columns} rows={items} dense />
          <div className="mt-3">
            <Pagination
              page={pagination?.page || 1}
              totalPages={pagination?.totalPages || 1}
              onChange={(p) => setPage(p)}
            />
          </div>
        </>
      )}
    </div>
  );
}
