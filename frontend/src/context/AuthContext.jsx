import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../api/client";
import { useToast } from "./ToastContext";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  const setToken = (t) =>
    t
      ? localStorage.setItem("authToken", t)
      : localStorage.removeItem("authToken");

  useEffect(() => {
    const t = localStorage.getItem("authToken");
    if (!t) {
      setBooting(false);
      return;
    }
    (async () => {
      try {
        const { data } = await api.get("/auth/profile");
        setUser(data?.data?.user || null);
      } catch {
        setToken(null);
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      setToken(null);
      setUser(null);
      toast.info("Sesión finalizada");
    }
    window.addEventListener("auth:unauthorized", onUnauthorized);
    return () =>
      window.removeEventListener("auth:unauthorized", onUnauthorized);
  }, [toast]);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    const t = data?.data?.token;
    const u = data?.data?.user;
    setToken(t);
    setUser(u || null);
    return u;
  };

  const logout = async () => {
    try {
      await api.get("/auth/logout");
    } catch {}
    setToken(null);
    setUser(null);
  };

  const value = useMemo(
    () => ({ user, booting, login, logout, setUser }),
    [user, booting]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
