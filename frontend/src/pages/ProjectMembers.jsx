import { useEffect, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

const ROLES = ["OWNER", "MAINTAINER", "DEVELOPER", "QA", "VIEWER"];

export default function ProjectMembers() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const projectId = id || sp.get("projectId");
  const toast = useToast();

  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState("VIEWER");
  const [busy, setBusy] = useState("");

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/api/projects/${projectId}/members`);
      setMembers(data?.data || []);
    } catch (e) {
      toast.error(
        e?.response?.data?.message || "No se pudieron cargar los miembros"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectId]);

  const addMember = async (e) => {
    e.preventDefault();
    if (!email) return;
    setBusy("add");
    try {
      await api.post(`/api/projects/${projectId}/members`, { email, role });
      toast.success("Miembro agregado");
      setEmail("");
      setRole("VIEWER");
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "No se pudo agregar");
    } finally {
      setBusy("");
    }
  };

  const updateRole = async (userId, newRole) => {
    setBusy(`u:${userId}`);
    try {
      await api.patch(`/api/projects/${projectId}/members/${userId}`, {
        role: newRole,
      });
      toast.success("Rol actualizado");
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "No se pudo actualizar el rol");
    } finally {
      setBusy("");
    }
  };

  const removeMember = async (userId) => {
    if (!confirm("¿Eliminar este miembro del proyecto?")) return;
    setBusy(`d:${userId}`);
    try {
      await api.delete(`/api/projects/${projectId}/members/${userId}`);
      toast.success("Miembro eliminado");
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.message || "No se pudo eliminar");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Miembros del Proyecto</h1>
        <Link to={`/projects/${projectId}`} className="text-sm underline">
          Volver
        </Link>
      </div>

      <form
        onSubmit={addMember}
        className="bg-white border rounded-xl p-4 flex flex-wrap gap-3 items-end"
      >
        <div className="flex-1 min-w-[260px]">
          <label className="text-sm">Email del usuario</label>
          <input
            className="border rounded w-full px-3 py-2"
            placeholder="usuario@dominio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!!busy}
          />
        </div>
        <div>
          <label className="text-sm">Rol</label>
          <select
            className="border rounded px-3 py-2"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={!!busy}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button
          className={`px-3 py-2 rounded bg-gray-900 text-white ${
            busy ? "opacity-60 cursor-not-allowed" : ""
          }`}
          disabled={!!busy}
        >
          {busy === "add" ? "Agregando…" : "Agregar"}
        </button>
      </form>

      <div className="bg-white border rounded-xl overflow-auto">
        {loading ? (
          <div className="p-4">Cargando…</div>
        ) : members.length === 0 ? (
          <div className="p-4 text-sm text-gray-600">Sin miembros</div>
        ) : (
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-4 py-2">Usuario</th>
                <th className="text-left px-4 py-2">Email</th>
                <th className="text-left px-4 py-2">Rol</th>
                <th className="text-right px-4 py-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId} className="border-t">
                  <td className="px-4 py-2">
                    {m.user?.firstName || ""} {m.user?.lastName || ""}
                  </td>
                  <td className="px-4 py-2">{m.user?.email}</td>
                  <td className="px-4 py-2">
                    <select
                      className="border rounded px-2 py-1"
                      value={m.role}
                      disabled={!!busy}
                      onChange={(e) => updateRole(m.userId, e.target.value)}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <button
                      className={`px-3 py-1.5 rounded border text-red-600 ${
                        busy ? "opacity-60 cursor-not-allowed" : ""
                      }`}
                      onClick={() => removeMember(m.userId)}
                      disabled={!!busy}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
