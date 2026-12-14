import { useCallback, useEffect, useRef, useState } from "react";

const DEBOUNCE_MS = 300;
const EMPTY = { rows: [], next: null, total: null };

// Lista paginada com busca no servidor. `fetchPage(q, cursor, signal)` devolve
// { rows, next, total } e precisa ser memorizada: mudar o termo ou a função (filtros)
// volta para a primeira página e cancela o que estiver em andamento.
export default function useServerSearch({ enabled, term, fetchPage }) {
  const q = term.trim();
  const [result, setResult] = useState(EMPTY);
  const [loadingMore, setLoadingMore] = useState(false);
  const [version, setVersion] = useState(0);
  const request = useRef(null);

  // `pending`: o que está na tela ainda não é a resposta do termo e filtros atuais
  const pending = enabled && (result.q !== q || result.fetchPage !== fetchPage || result.version !== version);

  // Efeito: sincroniza a lista com o servidor, com espera enquanto se digita
  useEffect(() => {
    if (!enabled) { setResult(EMPTY); return undefined; }
    const controller = new AbortController();
    request.current = controller;
    setLoadingMore(false);
    const timer = setTimeout(async () => {
      try {
        const page = await fetchPage(q, null, controller.signal);
        if (!controller.signal.aborted) setResult({ ...page, q, fetchPage, version });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ ...EMPTY, q, fetchPage, version, error });
      }
    }, q ? DEBOUNCE_MS : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, q, fetchPage, version]);

  const loadMore = useCallback(async () => {
    const { signal } = request.current;
    setLoadingMore(true);
    try {
      const page = await fetchPage(q, result.next, signal);
      if (signal.aborted) return;
      setResult((prev) => ({ ...prev, ...page, rows: [...prev.rows, ...page.rows], error: null }));
    } catch (error) {
      if (!signal.aborted) setResult((prev) => ({ ...prev, error }));
    } finally {
      if (!signal.aborted) setLoadingMore(false);
    }
  }, [fetchPage, q, result.next]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return {
    rows: enabled ? result.rows : [],
    total: pending ? null : result.total,
    error: pending ? null : result.error,
    // Enquanto a nova resposta não chega, a lista anterior continua na tela
    loading: pending && result.rows.length === 0,
    pending,
    hasMore: !pending && result.next != null,
    loadingMore,
    loadMore,
    reload,
  };
}
