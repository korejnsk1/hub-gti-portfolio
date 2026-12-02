import { SWITCH_WEB_INTERVAL_MIN, collectSwitchWeb } from "../utils/switchWeb.js";

// Lê a tabela MAC pelo site dos switches configurados (Sistema › Zabbix / AD › Switches pela web). Sem
// configuração não faz nada; salvar a configuração já dispara uma coleta.

export function startSwitchWebJob() {
  const tick = () => collectSwitchWeb().catch((err) => console.error("[switch-web] job:", err.message));
  setTimeout(tick, 15_000);
  setInterval(tick, SWITCH_WEB_INTERVAL_MIN * 60_000);
}
