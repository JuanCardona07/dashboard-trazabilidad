import { useEffect, useMemo, useRef } from "react";

export default function useSSE(options = {}) {
  const {
    url = "/api/events/stream",
    params,
    enabled = true,
    withCredentials = true,
    onEvent,
    onMessage,
    onError,
  } = options;

  const esRef = useRef(null);
  const onEventRef = useRef(onEvent);
  const onMessageRef = useRef(onMessage);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onEventRef.current = onEvent;
    onMessageRef.current = onMessage;
    onErrorRef.current = onError;
  }, [onEvent, onMessage, onError]);

  const finalUrl = useMemo(() => {
    const u = new URL(url, window.location.origin);
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
      });
    }
    return u.toString();
  }, [url, JSON.stringify(params)]);

  useEffect(() => {
    if (!enabled) return;

    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    const es = new EventSource(finalUrl, { withCredentials });
    esRef.current = es;

    const emit = (type, data) => {
      if (onEventRef.current) onEventRef.current(type, data);
    };

    emit("connecting", { url: finalUrl });
    es.onopen = () => emit("open", { url: finalUrl });

    const parseData = (e) => {
      try {
        return JSON.parse(e.data);
      } catch {
        return e.data;
      }
    };

    const onHello = (e) => emit("hello", parseData(e));
    const onPing = (e) => emit("ping", parseData(e));
    const onMsg = (e) => onMessageRef.current && onMessageRef.current(e.data);
    const onErr = (evt) => {
      emit("error");
      onErrorRef.current && onErrorRef.current(evt);
    };

    es.addEventListener("hello", onHello);
    es.addEventListener("ping", onPing);
    es.onmessage = onMsg;
    es.onerror = onErr;

    return () => {
      es.removeEventListener("hello", onHello);
      es.removeEventListener("ping", onPing);
      es.close();
      esRef.current = null;
    };
  }, [enabled, finalUrl, withCredentials]);

  return esRef;
}
