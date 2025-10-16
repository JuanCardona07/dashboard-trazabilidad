import { useEffect, useMemo, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

export default function VerifyEmail() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const mode = useMemo(
    () => (search.get("mode") || "verify").toLowerCase(),
    [search]
  );
  const token = search.get("token");
  const uid = search.get("uid");

  // forms
  const [email, setEmail] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(mode === "verify" ? "loading" : "idle");

  // VERIFICAR EMAIL (mode=verify)
  useEffect(() => {
    if (mode !== "verify") return;
    (async () => {
      if (!token || !uid) {
        setStatus("error");
        return;
      }
      try {
        await api.get("/api/auth/verify-email", { params: { token, uid } });
        setStatus("ok");
        toast.success("Email verificado");
        setTimeout(() => navigate("/projects"), 1200);
      } catch {
        setStatus("error");
        toast.error("No se pudo verificar el email");
      }
    })();
  }, [mode, token, uid, navigate, toast]);

  // SOLICITAR RESET (mode=request)
  async function handleRequestReset(e) {
    e.preventDefault();
    if (!email) return toast.error("Ingresa tu email");
    setBusy(true);
    try {
      const { data } = await api.post("/api/auth/request-reset", { email });
      toast.success(
        data?.message || "Enviamos instrucciones si el email existe"
      );
      // En dev te muestro el enlace directo para probar rápido
      if (data?.devUrl) {
        console.info("URL de prueba reset:", data.devUrl);
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message || "No se pudo enviar el enlace"
      );
    } finally {
      setBusy(false);
    }
  }

  // APLICAR NUEVA CONTRASEÑA (mode=reset)
  async function handleReset(e) {
    e.preventDefault();
    if (!token || !uid) return toast.error("Enlace inválido. Pide uno nuevo.");
    if (!p1 || !p2) return toast.error("Completa ambos campos");
    if (p1 !== p2) return toast.error("Las contraseñas no coinciden");

    setBusy(true);
    try {
      await api.post("/api/auth/reset-password", {
        uid,
        token,
        newPassword: p1,
      });
      toast.success("Contraseña actualizada. Inicia sesión.");
      navigate("/auth");
    } catch (err) {
      toast.error(
        err?.response?.data?.message || "No se pudo actualizar la contraseña"
      );
    } finally {
      setBusy(false);
    }
  }

  // UI por modo
  return (
    <div className="max-w-md mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-4">
        {mode === "verify"
          ? "Verificación de correo"
          : mode === "request"
          ? "Recuperar contraseña"
          : "Restablecer contraseña"}
      </h1>

      {/* VERIFY */}
      {mode === "verify" && (
        <>
          {status === "loading" && <div>Verificando…</div>}
          {status === "ok" && (
            <div className="rounded-xl border bg-emerald-50 text-emerald-900 p-4">
              ¡Listo! Tu email ha sido verificado. Redirigiendo…
            </div>
          )}
          {status === "error" && (
            <div className="rounded-xl border bg-red-50 text-red-700 p-4">
              Enlace inválido o expirado. Solicita uno nuevo desde tu cuenta.
            </div>
          )}
        </>
      )}

      {/* REQUEST */}
      {mode === "request" && (
        <form onSubmit={handleRequestReset} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Ingresa tu correo y te enviaremos un enlace para restablecer tu
            contraseña.
          </p>
          <input
            className="w-full rounded-lg border p-2"
            type="email"
            placeholder="tu@correo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button
            disabled={busy}
            className="w-full rounded-lg bg-black text-white py-2 disabled:opacity-50"
          >
            {busy ? "Enviando…" : "Enviar enlace"}
          </button>
          <button
            type="button"
            onClick={() => navigate("/auth")}
            className="text-sm underline"
          >
            Volver a iniciar sesión
          </button>
        </form>
      )}

      {/* RESET */}
      {mode === "reset" && (
        <form onSubmit={handleReset} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Ingresa tu nueva contraseña. Este enlace expira en poco tiempo.
          </p>
          <input
            className="w-full rounded-lg border p-2"
            type="password"
            placeholder="Nueva contraseña"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
          />
          <input
            className="w-full rounded-lg border p-2"
            type="password"
            placeholder="Confirmar contraseña"
            value={p2}
            onChange={(e) => setP2(e.target.value)}
          />
          <button
            disabled={busy}
            className="w-full rounded-lg bg-black text-white py-2 disabled:opacity-50"
          >
            {busy ? "Actualizando…" : "Actualizar contraseña"}
          </button>
          <button
            type="button"
            onClick={() => navigate("/auth")}
            className="text-sm underline"
          >
            Volver a iniciar sesión
          </button>
        </form>
      )}
    </div>
  );
}
