import http from "node:http";
import { loadPeople } from "./people.js";
import { resetFleet } from "./fleet.js";
import { createHandler, VERSION } from "./zabbix.js";

const PORT = Number(process.env.PORT || 8080);

async function reload() {
  const { people, source } = await loadPeople();
  resetFleet(people);
  console.log(`[mock] frota montada com ${people.length} pessoas (${source === "hub" ? "do banco do HUB" : "geradas"})`);
}

await reload();
http.createServer(createHandler({ reload })).listen(PORT, () => {
  console.log(`[mock] Zabbix ${VERSION} simulado em http://localhost:${PORT}/api_jsonrpc.php (controle em /mock)`);
});
