import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

export default function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/projects";

  const [form, setForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      await login(form.email, form.password);
      toast.success("Bienvenido");
      navigate(from, { replace: true });
    } catch (e2) {
      toast.error(e2?.response?.data?.message || "Credenciales inválidas");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <div className="w-full max-w-sm space-y-4">
        {/* Brand / App name */}
        <div className="text-center">
          <div className="inline-flex items-center gap-3">
            <div className="h-12 w-12 flex items-center justify-center rounded-md bg-gray-900 text-white font-bold text-lg">
              FT
            </div>
            <div className="text-left">
              <div className="text-2xl font-bold">FlowTrace</div>
              <div className="text-sm text-gray-500">Dashboard de trazabilidad</div>
            </div>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="bg-white border rounded-xl p-6 space-y-3"
        >
          <h2 className="text-lg font-semibold">Iniciar sesión</h2>

          <input
            className="w-full border rounded px-3 py-2"
            placeholder="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <input
            className="w-full border rounded px-3 py-2"
            placeholder="Contraseña"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <button
            className="w-full px-4 py-2 bg-gray-900 text-white rounded disabled:opacity-60"
            disabled={loading}
          >
            {loading ? "Entrando…" : "Entrar"}
          </button>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => navigate("/verify-email?mode=request")}
              className="text-xs text-gray-600 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
