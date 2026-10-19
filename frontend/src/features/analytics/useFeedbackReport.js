import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { fmtMonthLong, localDateStr } from "./dates";
import { exportFeedbackPdf } from "./pdf";

// Relatório de avaliações (CSAT), só para administradores: resumo e médias do mês (ou de um período
// personalizado), relatório anual e a lista de comentários com filtro por nota, busca e ordenação.

export const MIN_YEAR = 2025;

export default function useFeedbackReport({ enabled }) {
  const today = localDateStr();
  const thirtyAgo = localDateStr(Date.now() - 30 * 86400000);
  const minMonth = `${Number(today.slice(0, 4)) - 1}-01`; // janeiro do ano anterior

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [annual, setAnnual] = useState(false);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [annualData, setAnnualData] = useState([]);
  const [annualLoading, setAnnualLoading] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentsTotal, setCommentsTotal] = useState(0);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  // Período personalizado: alternativa ao navegador de mês, exclusivo com o anual
  const [customRange, setCustomRange] = useState(false);
  const [from, setFrom] = useState(thirtyAgo);
  const [to, setTo] = useState(today);
  // Filtro por nota, busca e ordenação: só afetam a lista de comentários
  const [ratingFilter, setRatingFilter] = useState(null); // null | 1-5 | "neg" (≤ 2)
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [sort, setSort] = useState("recent");
  const [rankSort, setRankSort] = useState("rating_desc");
  const [pdfBusy, setPdfBusy] = useState(false);
  const commentsRef = useRef(null);

  const periodQuery = useCallback(() => (customRange ? `from=${from}&to=${to}` : `month=${month}`), [customRange, from, to, month]);
  const periodLabel = customRange ? `${from} a ${to}` : fmtMonthLong(month);

  const commentsParams = useCallback((offset = 0) => {
    const params = new URLSearchParams(periodQuery());
    params.set("limit", "30");
    params.set("offset", String(offset));
    params.set("sort", sort);
    if (ratingFilter === "neg") params.set("maxRating", "2");
    else if (ratingFilter) { params.set("minRating", String(ratingFilter)); params.set("maxRating", String(ratingFilter)); }
    if (search.trim()) params.set("q", search.trim());
    return params.toString();
  }, [periodQuery, ratingFilter, search, sort]);

  // Busca de comentários com pausa na digitação
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  async function fetchAll() {
    const fq = `?${periodQuery()}`;
    const [s, t, c, d, n] = await Promise.all([
      api.get(`/analytics/feedback/summary${fq}`),
      api.get(`/analytics/feedback/by-technician${fq}`),
      api.get(`/analytics/feedback/by-category${fq}`),
      api.get(`/analytics/feedback/by-department${fq}`),
      api.get(`/analytics/feedback/by-nucleo${fq}`),
    ]);
    return { summary: s.data, byTech: t.data, byCat: c.data, byDept: d.data, byNucleo: n.data };
  }

  const loadMain = useCallback(() => {
    setLoading(true);
    setError("");
    fetchAll()
      .then((d) => { setData(d); setLoaded(true); })
      .catch(() => setError("Não foi possível carregar os dados de avaliação."))
      .finally(() => setLoading(false));
  }, [periodQuery]);

  const loadComments = useCallback(() => {
    setCommentsLoading(true);
    api.get(`/analytics/feedback/comments?${commentsParams(0)}`)
      .then((r) => { setComments(r.data.items); setCommentsTotal(r.data.total); })
      .catch(() => { setComments([]); setCommentsTotal(0); })
      .finally(() => setCommentsLoading(false));
  }, [commentsParams]);

  const loadMore = useCallback(() => {
    setMoreLoading(true);
    api.get(`/analytics/feedback/comments?${commentsParams(comments.length)}`)
      .then((r) => { setComments((prev) => [...prev, ...r.data.items]); setCommentsTotal(r.data.total); })
      .catch(() => {})
      .finally(() => setMoreLoading(false));
  }, [commentsParams, comments.length]);

  const loadAnnual = useCallback((y) => {
    setAnnualLoading(true);
    api.get(`/analytics/feedback/by-month?year=${y}`)
      .then((r) => setAnnualData(r.data))
      .catch(() => setAnnualData([]))
      .finally(() => setAnnualLoading(false));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (annual) loadAnnual(year); else loadMain();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, annual, year, month, customRange, from, to]);

  useEffect(() => {
    if (!enabled || annual) return;
    loadComments();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, annual, month, customRange, from, to, ratingFilter, search, sort]);

  const responded = useCallback((id, d) => {
    setComments((prev) => prev.map((c) => (c.id === id ? { ...c, adminResponse: d.adminResponse, adminResponseAt: d.adminResponseAt, adminResponseBy: d.adminResponseBy } : c)));
  }, []);

  // Anular muda as médias (não só o comentário): recarrega os agregados junto
  const voided = useCallback((id) => {
    setComments((prev) => prev.filter((c) => c.id !== id));
    setCommentsTotal((prev) => Math.max(0, prev - 1));
    loadMain();
  }, [loadMain]);

  // Garante os dados do período atual (o PDF pode ser pedido antes de abrir a aba)
  async function ensureData() {
    if (loaded) return data;
    const d = await fetchAll();
    setData(d); setLoaded(true);
    return d;
  }

  async function exportPdf() {
    setPdfBusy(true);
    try {
      const d = await ensureData();
      const range = customRange ? { from, to } : { from: `${month}-01`, to: today };
      await exportFeedbackPdf(d, periodLabel, range);
    } catch { setError("Não foi possível gerar o PDF."); } finally { setPdfBusy(false); }
  }

  function stepMonth(delta) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, m - 1 + delta);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (next < minMonth || next > today.slice(0, 7)) return;
    setMonth(next);
  }

  const negCount = data?.summary?.dist ? data.summary.dist.filter((d) => d.star <= 2).reduce((s, d) => s + d.count, 0) : 0;
  function showNegative() {
    setRatingFilter("neg");
    commentsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return {
    today, minMonth, data, loaded, loading, error, month, annual, setAnnual, year, setYear, annualData, annualLoading,
    comments, commentsTotal, commentsLoading, moreLoading, customRange, setCustomRange, from, setFrom, to, setTo,
    ratingFilter, setRatingFilter, searchInput, setSearchInput, sort, setSort, rankSort, setRankSort, pdfBusy, commentsRef,
    periodLabel, periodParams: `?${periodQuery()}`, negCount, loadMain, loadMore, responded, voided, stepMonth, showNegative, exportPdf, ensureData,
  };
}
