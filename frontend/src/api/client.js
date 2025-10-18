import axios from "axios";

const rawBase = import.meta.env.VITE_API_URL ?? "http://localhost:5000";
const normalizedBase = rawBase.replace(/\/$/, "");
const baseWithApi = normalizedBase.endsWith("/api")
  ? normalizedBase
  : `${normalizedBase}/api`;

const BASE_URL = baseWithApi;

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  withCredentials: true,
});

export function getAccessToken() {
  return localStorage.getItem("authToken");
}
export function setAccessToken(t) {
  if (t) localStorage.setItem("authToken", t);
  else localStorage.removeItem("authToken");
}

api.interceptors.request.use((config) => {
  if (config && typeof config.url === "string"){
    config.url = config.url.replace(/^\/api/, "");
  }

  const t = getAccessToken();
  if (t && !(config.headers && config.headers.Authorization)) {
    if (!config.headers) config.headers = {};
    config.headers.Authorization = `Bearer ${t}`;
  }
  return config;
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (!error.response) return Promise.reject(error);

    const { status } = error.response;

    if (status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (token) => {
              if (token) {
                originalRequest.headers.Authorization = `Bearer ${token}`;
                resolve(api(originalRequest));
              } else {
                reject(error);
              }
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshUrl = `${BASE_URL.replace(/\/$/,"")}/auth/refresh`;
        const refreshResp = await axios.post(refreshUrl, {}, { withCredentials: true, timeout: 15000 });

        const newToken =
          refreshResp?.data?.data?.accessToken ||
          refreshResp?.data?.accessToken ||
          refreshResp?.data?.data?.token ||
          refreshResp?.data?.token ||
          null;

        if (newToken) {
          // Guardar y aplicar token
          setAccessToken(newToken);
          api.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
          originalRequest.headers.Authorization = `Bearer ${newToken}`;

          processQueue(null, newToken);
          return api(originalRequest);
        } else {
          processQueue(new Error("no_token"), null);
          setAccessToken(null);
          window.dispatchEvent(new Event("auth:unauthorized"));
          return Promise.reject(error);
        }
      } catch (refreshError) {
        processQueue(refreshError, null);
        setAccessToken(null);
        window.dispatchEvent(new Event("auth:unauthorized"));
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    if (status === 401) {
      setAccessToken(null);
      window.dispatchEvent(new Event("auth:unauthorized"));
    }

    return Promise.reject(error);
  }
);

export default api;
