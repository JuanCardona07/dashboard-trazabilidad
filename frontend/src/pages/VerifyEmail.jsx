import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

const LOGIN_PATH = "/login";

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

  useEffect(() => {
    if (mode !== "verify") return;
    let mounted = true;

    (async () => {
      if (!token || !uid) {
        if (!mounted) return;
        setStatus("error");
        return;
      }
      try {
        await api.get("/api/auth/verify-email", { params: { token, uid } });
        if (!mounted) return;
        setStatus("ok");
        toast.success("Email verificado");
        setTimeout(() => navigate("/projects"), 1200);
      } catch (err) {
        if (!mounted) return;
        setStatus("error");
        toast.error("No se pudo verificar el email");
      }
    })();

    return () => {
      mounted = false;
    };
  }, [mode, token, uid, navigate, toast]);

  async function handleRequestReset(e) {
    e.preventDefault();
    if (!email) return toast.error("Ingresa tu email");
    setBusy(true);
    try {
      const { data } = await api.post("/api/auth/request-reset", { email });
      toast.success(data?.message || "Enviamos instrucciones si el email existe");
      if (data?.devUrl) console.info("URL de prueba reset:", data.devUrl);
    } catch (err) {
      toast.error(err?.response?.data?.message || "No se pudo enviar el enlace");
    } finally {
      setBusy(false);
    }
  }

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
      navigate(LOGIN_PATH);
    } catch (err) {
      toast.error(err?.response?.data?.message || "No se pudo actualizar la contraseña");
    } finally {
      setBusy(false);
    }
  }

  const Loader = ({ label = "Procesando…" }) => (
    <div className="flex items-center gap-3 text-gray-600">
      <svg
        className="animate-spin h-5 w-5 text-gray-600"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 018 8h-4l3 3-3 3h4a8 8 0 01-8 8v-4l-3 3 3 3v-4a8 8 0 01-8-8z"
        />
      </svg>
      <span>{label}</span>
    </div>
  );

  return (
    <div className="max-w-md mx-auto p-6">
      <h1 className="text-2xl font-semibold mb-4">
        {mode === "verify"
          ? "Verificación de correo"
          : mode === "request"
          ? "Recuperar contraseña"
          : "Restablecer contraseña"}
      </h1>

      {mode === "verify" && (
        <>
          {status === "loading" && (
            <div className="p-4 rounded-lg border bg-white">
              <Loader label="Verificando…" />
            </div>
          )}

          {status === "ok" && (
            <div className="rounded-xl border bg-emerald-50 text-emerald-900 p-4">
              ¡Listo! Tu email ha sido verificado. Redirigiendo…
            </div>
          )}

          {status === "error" && (
            <div className="rounded-xl border bg-red-50 text-red-700 p-4 space-y-3">
              <div>Enlace inválido o expirado.</div>
              <div className="text-sm text-gray-700">
                Puedes solicitar un nuevo enlace o volver a iniciar sesión.
              </div>
              <div className="flex gap-2 mt-2">
                <Link
                  to="/"
                  className="px-3 py-1 rounded border text-sm hover:bg-gray-50"
                >
                  Volver al inicio
                </Link>
                <Link
                  to={LOGIN_PATH}
                  className="px-3 py-1 rounded bg-gray-900 text-white text-sm"
                >
                  Volver a iniciar sesión
                </Link>
              </div>
            </div>
          )}
        </>
      )}

      {/* REQUEST */}
      {mode === "request" && (
        <form onSubmit={handleRequestReset} className="space-y-4">
          <p className="text-sm text-gray-600">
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

          <div className="flex justify-between items-center">
            <Link to={LOGIN_PATH} className="text-sm underline">
              Volver a iniciar sesión
            </Link>
            <Link to="/" className="text-sm text-gray-600">
              Volver al inicio
            </Link>
          </div>
        </form>
      )}

      {/* RESET */}
      {mode === "reset" && (
        <form onSubmit={handleReset} className="space-y-4">
          <p className="text-sm text-gray-600">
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

          <div className="flex justify-between items-center">
            <Link to={LOGIN_PATH} className="text-sm underline">
              Volver a iniciar sesión
            </Link>
            <Link to="/" className="text-sm text-gray-600">
              Volver al inicio
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
