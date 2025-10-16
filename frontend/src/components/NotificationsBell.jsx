import { useEffect, useState } from "react";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

export default function NotificationsBell({ projectId }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/api/notifications", {
        params: { projectId, unread: unreadOnly ? 1 : undefined, pageSize: 10 },
      });
      setRows(data?.data || []);
    } catch (e) {
      toast.error("No se pudieron cargar notificaciones");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, unreadOnly, projectId]);

  useEffect(() => {
    const id = setInterval(() => {
      if (open) load();
    }, 60000);
    return () => clearInterval(id);
  }, [open]);

  const markAll = async () => {
    try {
      await api.post("/api/notifications/mark-all-read", { projectId });
      load();
    } catch {
      toast.error("No se pudo marcar como leído");
    }
  };

  const unreadCount = rows.filter((r) => !r.isRead).length;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative px-3 py-1.5 rounded border"
        title="Notificaciones"
      >
        🔔
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs rounded-full px-1">
            {unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-96 max-w-[95vw] bg-white border rounded-xl shadow p-3 z-50">
          <div className="flex items-center justify-between mb-2">
            <div className="font-medium">Notificaciones</div>
            <div className="flex items-center gap-2">
              <label className="text-xs flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                solo no leídas
              </label>
              <button onClick={markAll} className="text-xs underline">
                Marcar todas como leídas
              </button>
            </div>
          </div>
          {loading ? (
            <div className="text-sm text-gray-500">Cargando…</div>
          ) : rows.length === 0 ? (
            <div className="text-sm text-gray-500">Sin notificaciones</div>
          ) : (
            <ul className="space-y-2 max-h-80 overflow-auto">
              {rows.map((n) => (
                <li key={n.id} className="border rounded p-2">
                  <div className="text-xs text-gray-500">
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                  <div className="text-sm font-medium">{n.title}</div>
                  {n.message && (
                    <div className="text-xs text-gray-700">{n.message}</div>
                  )}
                  <div className="text-[10px] uppercase mt-1 text-gray-500">
                    {n.type} • {n.level}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
