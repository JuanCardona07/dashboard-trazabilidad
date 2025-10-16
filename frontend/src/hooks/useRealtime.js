import { useEffect, useMemo, useRef } from "react";

export default function useRealtime(options = {}) {
  const {
    wsUrl = "/api/events/ws",
    sseUrl = "/api/events/stream",
    params,
    enabled = true,
    withCredentials = true,
    namedEvents = [],
    onEvent,
    onError,
  } = options;

  const onEventRef = useRef(onEvent);
  const onErrorRef = useRef(onError);
  const connRef = useRef({ type: null, instance: null });

  useEffect(() => { onEventRef.current = onEvent; }, [onEvent]);
  useEffect(() => { onErrorRef.current = onError; }, [onEvent]);

  const wsFinalUrl = useMemo(() => {
    const u = new URL(wsUrl, window.location.origin);
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
      });
    }
    u.protocol = u.protocol.replace("http", "ws");
    return u.toString();
  }, [wsUrl, JSON.stringify(params)]);

  const sseFinalUrl = useMemo(() => {
    const u = new URL(sseUrl, window.location.origin);
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
      });
    }
    return u.toString();
  }, [sseUrl, JSON.stringify(params)]);

  useEffect(() => {
    if (!enabled) return;

    const cleanup = () => {
      if (connRef.current.instance) {
        try {
          if (connRef.current.type === "ws") connRef.current.instance.close();
          if (connRef.current.type === "sse") connRef.current.instance.close();
        } catch {}
      }
      connRef.current = { type: null, instance: null};
    };

    const emit = (type, payload) => {
      if (onEventRef.current) onEventRef.current(Type, payload);
    };

    const connectSSE = () => {
      const es = new EventSource(sseFinalUrl, { withCredentials});
      connRef.current = { type: "sse", instance: es};

      const safeParse = (data) => {
        try { return JSON.parse(data); } catch { return data; }
      };

      es.onopen = () => emit("open", { transport: "sse"});
      es.onerror = (err) => {
        if (onErrorRef.current) onErrorRef.current(err);
        emit("error", { transport: "sse"});
      };
      es.onmessage = (e) => emit("message", safeParse(e.data));

      const know = new Set([ "hello", "ping", ...namedEvents]);
      know.forEach((evt) => {
        es.addEventListener(evt, (e) => emit(evt, safeParse(e.data)));
      });
    };

    const tryWS = () => {
      try {
        const ws = new WebSocket(wsFinalUrl);
        connRef.current = { type: "ws", instance: ws};

        ws.onopen = () => emit("open", { transport: "ws"});
        ws.onerror = (err) => {
          if (onErrorRef.current) onErrorRef.current(err);
          emit("error", { transport: "ws"});
          cleanup();
          connectSSE();
        };
        ws.onclose = () => emit("close", { transport: "ws"});
        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data);
            if(msg && msg.type) emit(msg.type, msg.payload);
            else emit("message", msg);
          } catch {
            emit("message", e.data)
          }
        };
        return true;
      } catch {
        return false;
      }
    };

    const ok = tryWS();
    if (!ok) connectSSE();

    return cleanup;
  }, [enabled, wsFinalUrl, sseFinalUrl, withCredentials, namedEvents]);

  return connRef;

}
