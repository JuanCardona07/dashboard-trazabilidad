import { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

export default function ResetPassword() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const uid = search.get("uid");
  const token = search.get("token");

  const [form, setForm] = useState({ newPassword: "", confirm: "" });
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!uid || !token) {
      toast.error("Enlace inválido");
      return;
    }
    if (form.newPassword.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres");
      return;
    }
    if (form.newPassword !== form.confirm) {
      toast.error("Las contraseñas no coinciden");
      return;
    }
    try {
      setLoading(true);
      await api.post("/api/auth/reset-password", {
        uid,
        token,
        newPassword: form.newPassword,
      });
      toast.success("Contraseña actualizada");
      navigate("/login");
    } catch (e) {
      toast.error(e?.response?.data?.message || "No se pudo restablecer");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto p-6 space-y-4">
      <h1 className="text-2xl font-semibold">Restablecer contraseña</h1>
      <form
        onSubmit={submit}
        className="bg-white border rounded-xl p-4 space-y-3"
      >
        <input
          type="password"
          className="w-full border rounded px-3 py-2"
          placeholder="Nueva contraseña"
          value={form.newPassword}
          onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
        />
        <input
          type="password"
          className="w-full border rounded px-3 py-2"
          placeholder="Confirmar contraseña"
          value={form.confirm}
          onChange={(e) => setForm({ ...form, confirm: e.target.value })}
        />
        <button
          className="px-4 py-2 bg-gray-900 text-white rounded disabled:opacity-60"
          disabled={loading}
        >
          {loading ? "Guardando…" : "Guardar"}
        </button>
      </form>
    </div>
  );
}
