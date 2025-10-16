import { useEffect, useState } from "react";
import api from "../api/client";
import { useToast } from "../context/ToastContext";

export default function EmailVerifyBanner() {
  const [needs, setNeeds] = useState(false);
  const [sending, setSending] = useState(false);
  const toast = useToast();

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/api/auth/profile");
        const verified = data?.data?.user?.emailVerifiedAt;
        setNeeds(!verified);
      } catch {
        // si no logueado, oculto
        setNeeds(false);
      }
    })();
  }, []);

  const send = async () => {
    try {
      setSending(true);
      const { data } = await api.post("/api/auth/send-verification");
      toast.success("Correo de verificación enviado");
      if (data?.devToken) {
        console.log("DEV verify token:", data.devToken);
      }
    } catch (e) {
      toast.error("No se pudo enviar el correo");
    } finally {
      setSending(false);
    }
  };

  if (!needs) return null;

  return (
    <div className="mb-4 rounded-xl border bg-amber-50 text-amber-900 p-3 flex items-center justify-between">
      <div className="text-sm">
        Tu email aún no está verificado. Revisa tu bandeja o reenvía el enlace.
      </div>
      <button
        onClick={send}
        disabled={sending}
        className="px-3 py-1.5 text-sm rounded bg-amber-900 text-white disabled:opacity-60"
      >
        {sending ? "Enviando…" : "Reenviar verificación"}
      </button>
    </div>
  );
}
