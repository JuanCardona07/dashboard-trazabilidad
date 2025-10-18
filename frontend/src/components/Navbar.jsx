import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export default function Navbar() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [busy, setBusy] = useState(false);

  const handleLogout = async () => {
    const ok = window.confirm("¿Cerrar sesión?");
    if (!ok) return;

    setBusy(true);
    try {
      await logout();
      toast.success("Sesión cerrada");
      navigate("/login");
    } catch (e) {
      console.error("Logout error:", e);
      toast.error("No se pudo cerrar la sesión");
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="bg-white border-b">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-md bg-gray-900 flex items-center justify-center text-white font-bold">
                T
              </div>
              <span className="font-semibold text-lg text-gray-900">
                Trazabilidad
              </span>
            </Link>
          </div>

          {/* Controls right */}
          <div className="flex items-center gap-3">
            {/* Optional quick links */}
            <nav className="hidden md:flex items-center gap-2">
              <Link to="/projects" className="text-sm px-3 py-1.5 rounded hover:bg-gray-100">
                Proyectos
              </Link>
              <Link to="/reports" className="text-sm px-3 py-1.5 rounded hover:bg-gray-100">
                Reportes
              </Link>
            </nav>

            {/* User info + logout */}
            <div className="flex items-center gap-3">
              {user ? (
                <>
                  <div className="text-right mr-2 hidden sm:block">
                    <div className="text-sm font-medium text-gray-800">
                      {user.firstName ? `${user.firstName} ${user.lastName || ""}` : user.email}
                    </div>
                    <div className="text-xs text-gray-500">{user.role}</div>
                  </div>

                  <button
                    onClick={handleLogout}
                    disabled={busy}
                    className="px-3 py-1.5 bg-red-600 text-white rounded text-sm hover:bg-red-700 disabled:opacity-60"
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                  >
                    {busy ? "Saliendo…" : "Cerrar sesión"}
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <Link to="/login" className="text-sm px-3 py-1.5 rounded border hover:bg-gray-50">
                    Iniciar sesión
                  </Link>
                  <Link to="/register" className="text-sm px-3 py-1.5 rounded bg-gray-900 text-white hover:bg-black">
                    Crear cuenta
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
