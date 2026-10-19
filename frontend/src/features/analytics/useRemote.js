import { useEffect, useState } from "react";
import { api } from "../../lib/api";

// Busca um indicador sob demanda: só chama a API quando `enabled` (a aba/visão está aberta) e
// refaz a chamada quando o caminho ou os parâmetros mudam. `reload` força nova busca.
export default function useRemote(path, { params = "", enabled = true } = {}) {
  const [state, setState] = useState({ data: null, loading: enabled, error: false });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let stale = false;
    setState((s) => ({ ...s, loading: true, error: false }));
    api.get(`${path}${params}`)
      .then((r) => { if (!stale) setState({ data: r.data, loading: false, error: false }); })
      .catch(() => { if (!stale) setState({ data: null, loading: false, error: true }); });
    return () => { stale = true; };
  }, [path, params, enabled, tick]);

  return { ...state, reload: () => setTick((t) => t + 1) };
}
