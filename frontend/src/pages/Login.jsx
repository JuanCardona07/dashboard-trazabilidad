import { useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { link } from "react-router-dom";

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
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-white border rounded-xl p-6 space-y-3"
      >
        <h1 className="text-xl font-semibold">Iniciar sesión</h1>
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
        <p className="text-xs text-gray-600">
          <button
            type="button"
            onClick={() => navigate("/verify-email?mode=request")}
            className="text-xs text-gray-600 hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </button>
        </p>
      </form>
    </div>
  );
}
