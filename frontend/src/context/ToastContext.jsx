import { createContext, useContext, useMemo, useState } from "react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const remove = (id) => setToasts((t) => t.filter((x) => x.id !== id));
  const push = ({ title, message, type = "info", duration = 3000 }) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setToasts((t) => [...t, { id, title, message, type }]);
    if (duration) setTimeout(() => remove(id), duration);
  };

  const api = useMemo(
    () => ({
      push,
      success: (m, t = "Listo") =>
        push({ title: t, message: m, type: "success" }),
      error: (m, t = "Error") =>
        push({ title: t, message: m, type: "error", duration: 5000 }),
      info: (m, t = "Info") => push({ title: t, message: m, type: "info" }),
    }),
    []
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="fixed top-4 right-4 z-50 space-y-2 w-[320px] max-w-[90vw]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl shadow border p-3 bg-white animate-[fadeIn_.2s_ease-out]
              ${
                t.type === "success"
                  ? "border-emerald-200"
                  : t.type === "error"
                  ? "border-red-200"
                  : "border-gray-200"
              }`}
          >
            <div className="flex items-start gap-2">
              <span
                className={`mt-0.5 text-lg leading-none
                ${
                  t.type === "success"
                    ? "text-emerald-600"
                    : t.type === "error"
                    ? "text-red-600"
                    : "text-gray-600"
                }`}
              >
                {t.type === "success" ? "✔" : t.type === "error" ? "⚠" : "ℹ"}
              </span>
              <div className="flex-1">
                <div className="text-sm font-medium">{t.title}</div>
                {t.message && (
                  <div className="text-xs text-gray-600">{t.message}</div>
                )}
              </div>
              <button
                onClick={() => remove(t.id)}
                className="text-gray-400 hover:text-gray-700 text-sm px-1"
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
