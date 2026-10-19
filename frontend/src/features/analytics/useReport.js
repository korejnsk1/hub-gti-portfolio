import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useSocket, useSocketConnected } from "../../context/SocketContext";
import { prevPeriod } from "./dates";

// Dados dos relatórios de chamados, OS e Parqueamento. Chamados carregam sempre (alimentam os
// indicadores e o PDF); OS e Parqueamento só quando a aba é aberta. O período anterior, com a mesma
// duração, vem junto para a comparação dos indicadores.

const q = (from, to) => `?from=${from}&to=${to}T23:59:59`;

async function fetchOs(range) {
  const query = q(range.from, range.to);
  const [s, t, u, te, m] = await Promise.all([
    api.get(`/analytics/os/by-status${query}`),
    api.get(`/analytics/os/by-tipo${query}`),
    api.get(`/analytics/os/by-unit${query}`),
    api.get(`/analytics/os/by-tecnico${query}`),
    api.get(`/analytics/os/by-month${query}`),
  ]);
  return { data: { byStatus: s.data, byTipo: t.data, byUnit: u.data, byTecnico: te.data }, monthly: m.data };
}

export default function useReport({ panel, range }) {
  const socket = useSocket();
  const connected = useSocketConnected();

  // Chamados
  const [data, setData] = useState({});
  const [daily, setDaily] = useState([]);
  const [monthly, setMonthly] = useState([]);
  const [others, setOthers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sla, setSla] = useState(null);
  const [totals, setTotals] = useState(null);
  const [prevTotals, setPrevTotals] = useState(null);

  // OS
  const [osData, setOsData] = useState({});
  const [osMonthly, setOsMonthly] = useState([]);
  const [osLoading, setOsLoading] = useState(false);
  const [osLoaded, setOsLoaded] = useState(false);

  // Parqueamento (estado atual, sem recorte por período)
  const [assetsData, setAssetsData] = useState({});
  const [assetsLoading, setAssetsLoading] = useState(false);

  const load = useCallback((from, to) => {
    setLoading(true);
    const query = q(from, to);
    const prev = prevPeriod({ from, to });
    const prevQuery = q(prev.from, prev.to);
    Promise.all([
      api.get(`/analytics/by-unit${query}`),
      api.get(`/analytics/by-technician${query}`),
      api.get(`/analytics/by-department${query}`),
      api.get(`/analytics/by-category${query}`),
      api.get(`/analytics/by-subcategory${query}`),
      api.get(`/analytics/avg-resolution${query}`),
      api.get(`/analytics/avg-resolution-by-unit${query}`),
      api.get(`/analytics/other${query}`),
      api.get(`/analytics/top-requesters${query}`),
      api.get(`/analytics/by-day${query}`),
      api.get(`/analytics/by-month${query}`),
      api.get(`/analytics/sla${query}`),
      api.get(`/analytics/totals${query}`),
      api.get(`/analytics/totals${prevQuery}`),
    ]).then(([u, t, d, c, sc, a, au, o, r, day, mon, slaRes, tot, prevTot]) => {
      setData({
        byUnit: u.data, byTech: t.data, byDept: d.data, byCat: c.data, bySubcat: sc.data,
        avg: a.data, avgByUnit: au.data, topRequesters: r.data.map((x) => ({ name: x.name, total: x.total })),
      });
      setOthers(o.data);
      setDaily(day.data);
      setMonthly(mon.data);
      setSla(slaRes.data);
      setTotals(tot.data);
      setPrevTotals({ data: prevTot.data, range: prev });
    }).finally(() => setLoading(false));
  }, []);

  const loadOs = useCallback((from, to) => {
    setOsLoading(true);
    fetchOs({ from, to })
      .then(({ data: d, monthly: m }) => { setOsData(d); setOsMonthly(m); setOsLoaded(true); })
      .finally(() => setOsLoading(false));
  }, []);

  const loadAssets = useCallback(() => {
    setAssetsLoading(true);
    api.get("/analytics/assets/summary").then((r) => setAssetsData(r.data)).finally(() => setAssetsLoading(false));
  }, []);

  useEffect(() => { load(range.from, range.to); }, [range, load]);
  useEffect(() => { if (panel === "os") loadOs(range.from, range.to); }, [panel, range, loadOs]);
  useEffect(() => { if (panel === "ativos") loadAssets(); }, [panel, loadAssets]);

  // Um chamado excluído muda os números do período
  useEffect(() => {
    const s = socket?.current;
    if (!s) return undefined;
    const onDeleted = () => load(range.from, range.to);
    s.on("ticket:deleted", onDeleted);
    return () => s.off("ticket:deleted", onDeleted);
  }, [socket, connected, load, range]);

  // Para o "PDF completo": garante os dados de OS mesmo sem ter aberto a aba
  async function ensureOs() {
    if (osLoaded) return { data: osData, monthly: osMonthly };
    const res = await fetchOs(range);
    setOsData(res.data); setOsMonthly(res.monthly); setOsLoaded(true);
    return res;
  }

  return {
    data, daily, monthly, others, loading, sla, totals, prevTotals,
    osData, osMonthly, osLoading, osLoaded, assetsData, assetsLoading,
    loadAssets, ensureOs,
  };
}
