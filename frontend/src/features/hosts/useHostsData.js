import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";

// Computadores do Zabbix (GET /hosts). O servidor guarda em cache pelo intervalo configurado; "Atualizar"
// pede dados novos (o servidor ignora pedidos seguidos em menos de 30s).
export function useHostsData() {
  const [state, setState] = useState({ status: "loading", data: null, error: "", code: null, refreshing: false });
  const alive = useRef(true);

  const load = useCallback(async (refresh = false) => {
    setState((s) => (s.data ? { ...s, refreshing: true } : { ...s, status: "loading" }));
    try {
      const r = await api.get("/hosts", { params: refresh ? { refresh: 1 } : {} });
      if (alive.current) setState({ status: "ok", data: r.data, error: "", code: null, refreshing: false });
    } catch (ex) {
      if (!alive.current) return;
      const error = ex.response?.data?.error || "Não foi possível carregar os computadores";
      const code = ex.response?.data?.code ?? null;
      // Com dados já na tela, uma falha ao atualizar não apaga o que estava lá
      setState((s) => (s.data ? { ...s, refreshing: false, error } : { status: "error", data: null, error, code, refreshing: false }));
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  // Atualiza sozinho (tela parada numa TV, por exemplo). O servidor guarda o Zabbix pelo intervalo
  // configurado; perguntar na metade dele faz a tela nunca ficar mais de um intervalo atrasada.
  const intervalMin = state.data?.intervalMin;
  useEffect(() => {
    if (!intervalMin) return undefined;
    const t = setInterval(() => load(false), Math.max(30000, (intervalMin * 60000) / 2));
    return () => clearInterval(t);
  }, [intervalMin, load]);

  // reload: dados de novo sem forçar o Zabbix (depois de mudar redes, que o servidor aplica nos computadores)
  return { ...state, refresh: () => load(true), reload: () => load(false) };
}
