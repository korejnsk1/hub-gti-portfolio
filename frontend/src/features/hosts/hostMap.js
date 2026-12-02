// Regras puras do mapa de hosts: disposição, círculo dos grupos, enquadramento e o que fica salvo
// no navegador. Coordenadas "do mundo" em px, com a ORGAO na origem; a tela = mundo × k + (x, y).

export const NODE_HALF = { w: 70, h: 62 };
export const CENTER_RADIUS = 72;
export const GROUP_PAD = 92;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 2.5;
const STORAGE_PREFIX = "hd:hosts-map:v1";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const isPoint = (p) => p && finite(p.x) && finite(p.y);

export const fold = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Busca sem acento: todas as palavras digitadas precisam aparecer no hostname, IP, usuário ou setor
export function hostMatches(host, text) {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([host.hostname, host.ip, host.user, host.hubUser?.name, host.department, host.nucleo, host.mac, host.switchPort?.switchName, host.switchPort?.port].join(" "));
  return words.every((w) => hay.includes(w));
}

// Filtros rápidos da tela (somam com a busca: o computador precisa passar em todos os ligados)
export const NO_FILTERS = { status: "all", maintenance: false, security: false, alert: false, group: "" };

export const filtersOn = (f) => f.status !== "all" || f.maintenance || f.security || f.alert || f.group !== "";

// signals = sinais do computador (hostSignals.signalsOf); group = grupo dele no mapa ou null.
// group "none" = sem grupo; outro valor = id do grupo (vem do <select> como texto)
export function hostPasses(host, text, f, { signals, group } = {}) {
  if (!hostMatches(host, text)) return false;
  if (f.status === "online" && host.status === "offline") return false;
  if (f.status === "offline" && (host.status !== "offline" || host.stale)) return false;
  if (f.status === "stale" && !host.stale) return false;
  if (f.maintenance && !signals?.maintenance) return false;
  if (f.security && !signals?.open?.length) return false;
  if (f.alert && !(host.alert || host.status === "warning")) return false;
  if (f.group === "none" && group) return false;
  if (f.group && f.group !== "none" && String(group?.id) !== String(f.group)) return false;
  return true;
}

// Enter na busca: vai para o próximo resultado depois do que está aberto, voltando ao primeiro no fim
export function nextMatch(ids, currentId) {
  if (!ids.length) return null;
  const i = ids.indexOf(currentId);
  return ids[(i + 1) % ids.length];
}

export function toggleId(ids, id) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
export const clampZoom = (k) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k));

// Bolhas dos grupos e das redes ficam no mapa junto com as posições dos computadores, com estas chaves
export const hubKey = (groupId) => `g:${groupId}`;
export const netKey = (networkId) => `n:${networkId}`;
export const NETWORK_RADIUS = 56;

// Computadores de um grupo em anéis em volta da bolha: o primeiro a 140 px, e cada anel seguinte mais
// largo, com 150 px de arco por computador (a largura do cartão), para nada ficar por cima
const RING_FIRST = 140;
const RING_GAP = 135;
const SLOT_ARC = 150;

export function ringSlots(n) {
  const out = [];
  let ring = 0;
  while (out.length < n) {
    const r = RING_FIRST + ring * RING_GAP;
    const cap = Math.max(1, Math.floor((2 * Math.PI * r) / SLOT_ARC));
    const take = Math.min(cap, n - out.length);
    // O último anel, incompleto, se espalha pela volta inteira (sem buraco num lado); anéis ímpares
    // giram meio passo para os cartões não ficarem enfileirados com os do anel de dentro
    const offset = ring % 2 ? Math.PI / take : 0;
    for (let i = 0; i < take; i++) {
      const a = (i / take) * 2 * Math.PI - Math.PI / 2 + offset;
      out.push({ x: Math.round(r * Math.cos(a)), y: Math.round(r * Math.sin(a)) });
    }
    ring += 1;
  }
  return out;
}

function clusterRadius(n) {
  if (n <= 0) return 0;
  let ring = 0;
  let placed = 0;
  while (placed < n) {
    placed += Math.max(1, Math.floor((2 * Math.PI * (RING_FIRST + ring * RING_GAP)) / SLOT_ARC));
    ring += 1;
  }
  return RING_FIRST + (ring - 1) * RING_GAP;
}

// Itens a espalhar em volta de um centro: um por grupo (a bolha com os computadores) e um por
// computador sem grupo
function buildItems(hosts, groups) {
  const ids = new Set(hosts.map((h) => h.id));
  const grouped = new Set();
  const items = [];
  for (const g of groups) {
    const members = g.hostIds.filter((id) => ids.has(id) && !grouped.has(id));
    if (!members.length) continue;
    members.forEach((id) => grouped.add(id));
    items.push({ groupId: g.id, members, radius: clusterRadius(members.length) + GROUP_PAD });
  }
  for (const h of hosts) if (!grouped.has(h.id)) items.push({ members: [h.id], radius: 80 });
  return items;
}

// Grupos em anéis em volta de (cx, cy) (um anel só com dezenas de grupos fica grande demais para a
// tela): os maiores no anel de dentro; cada anel enche até dar a volta e o próximo começa por fora.
// Devolve o raio ocupado.
function placeRings(items, cx0, cy0, positions, start) {
  const gap = 40;
  const queue = [...items].sort((a, b) => b.radius - a.radius);
  let inner = start;
  let outer = start;
  let ringNo = 0;
  while (queue.length) {
    const maxR = queue[0].radius;
    const ringR = inner + maxR;
    // Ângulo que cada círculo ocupa no anel, pela corda (com círculo grande perto do centro, o arco
    // engana e os vizinhos se encostam)
    const angleOf = (r) => 2 * Math.asin(Math.min(1, (r + gap / 2) / ringR));
    const ring = [];
    let used = 0;
    while (queue.length) {
      const need = angleOf(queue[0].radius);
      if (ring.length && used + need > 2 * Math.PI) break;
      ring.push(queue.shift());
      used += need;
    }
    // O que sobra da volta é repartido igualmente entre eles, para o anel ficar por inteiro
    const extra = Math.max(0, 2 * Math.PI - used) / ring.length;
    let angle = -Math.PI / 2 + (ringNo % 2 ? Math.PI / ring.length : 0);
    for (const it of ring) {
      const span = angleOf(it.radius) + extra;
      const a = angle + span / 2;
      angle += span;
      const cx = Math.round(cx0 + ringR * Math.cos(a));
      const cy = Math.round(cy0 + ringR * Math.sin(a));
      if (it.groupId == null) {
        positions[it.members[0]] = { x: cx, y: cy };
        continue;
      }
      positions[hubKey(it.groupId)] = { x: cx, y: cy };
      ringSlots(it.members.length).forEach((s, i) => { positions[it.members[i]] = { x: cx + s.x, y: cy + s.y }; });
    }
    outer = ringR + maxR;
    inner = outer + gap;
    ringNo += 1;
  }
  return outer;
}

// Rede de um grupo: a da maioria dos computadores dele (null = rede principal, a ORGAO)
export function groupNetworkId(group, hostsById) {
  const count = new Map();
  for (const id of group.hostIds) {
    const h = hostsById.get(id);
    if (!h) continue;
    const n = h.networkId ?? null;
    count.set(n, (count.get(n) ?? 0) + 1);
  }
  let best = null;
  let most = 0;
  for (const [n, c] of count) if (c > most) { best = n; most = c; }
  return best;
}

// Sem redes cadastradas: tudo em volta da ORGAO. Com redes: a ORGAO no meio com a rede principal e
// cada rede numa bolha própria em volta, com os grupos e computadores dela.
export function autoLayout(hosts, groups, networks = []) {
  const positions = { center: { x: 0, y: 0 } };
  if (!networks.length) {
    placeRings(buildItems(hosts, groups), 0, 0, positions, CENTER_RADIUS + 90);
    return positions;
  }

  const known = new Set(networks.map((n) => n.id));
  const byId = new Map(hosts.map((h) => [h.id, h]));
  const buckets = new Map([[null, { hosts: [], groups: [] }], ...networks.map((n) => [n.id, { hosts: [], groups: [] }])]);
  const bucket = (id) => buckets.get(known.has(id) ? id : null);
  const inGroup = new Set();
  for (const g of groups) {
    const b = bucket(groupNetworkId(g, byId));
    b.groups.push(g);
    for (const id of g.hostIds) {
      const h = byId.get(id);
      if (h && !inGroup.has(id)) { inGroup.add(id); b.hosts.push(h); }
    }
  }
  for (const h of hosts) if (!inGroup.has(h.id)) bucket(h.networkId ?? null).hosts.push(h);

  const main = buckets.get(null);
  const mainR = placeRings(buildItems(main.hosts, main.groups), 0, 0, positions, CENTER_RADIUS + 90);
  networks.forEach((n, i) => {
    const b = buckets.get(n.id);
    const local = {};
    const r = placeRings(buildItems(b.hosts, b.groups), 0, 0, local, NETWORK_RADIUS + 90);
    const a = -Math.PI / 2 + (i / networks.length) * 2 * Math.PI + Math.PI / Math.max(networks.length, 2);
    const d = mainR + r + 260;
    const cx = Math.round(d * Math.cos(a));
    const cy = Math.round(d * Math.sin(a));
    positions[netKey(n.id)] = { x: cx, y: cy };
    for (const [k, p] of Object.entries(local)) positions[k] = { x: p.x + cx, y: p.y + cy };
  });
  return positions;
}

// Completa posições faltando (host novo, ou nada salvo) sem mexer nas que a pessoa arrumou. A bolha de um
// grupo cujos computadores já foram arrumados fica sem posição: groupHub a põe no meio deles.
export function withDefaults(saved, hosts, groups, networks = []) {
  const auto = autoLayout(hosts, groups, networks);
  const out = { center: isPoint(saved?.center) ? saved.center : auto.center };
  for (const h of hosts) out[h.id] = isPoint(saved?.[h.id]) ? saved[h.id] : auto[h.id];
  for (const g of groups) {
    const k = hubKey(g.id);
    if (isPoint(saved?.[k])) out[k] = saved[k];
    else if (auto[k] && !g.hostIds.some((id) => isPoint(saved?.[id]))) out[k] = auto[k];
  }
  for (const n of networks) {
    const k = netKey(n.id);
    out[k] = isPoint(saved?.[k]) ? saved[k] : auto[k];
  }
  return out;
}

// Onde a bolha do grupo aparece: a posição dela, ou o meio dos computadores (com um só, logo acima dele)
export function groupHub(group, positions) {
  const own = positions[hubKey(group.id)];
  if (isPoint(own)) return own;
  const pts = group.hostIds.map((id) => positions[id]).filter(isPoint);
  if (!pts.length) return null;
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y - RING_FIRST };
  const c = groupCircle(pts);
  return { x: Math.round(c.cx), y: Math.round(c.cy) };
}

export function groupCircle(points) {
  if (!points.length) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const far = Math.max(...points.map((p) => Math.hypot(p.x - cx, p.y - cy)));
  return { cx, cy, r: far + GROUP_PAD };
}

// Onde cai um host recém-colocado num grupo: na borda do que já existe, girando pelo ângulo de ouro
export function placeInGroup(memberPoints) {
  const c = groupCircle(memberPoints);
  if (!c) return null;
  const a = memberPoints.length * 2.39996;
  const d = Math.max(130, c.r - GROUP_PAD + 110);
  return { x: Math.round(c.cx + d * Math.cos(a)), y: Math.round(c.cy + d * Math.sin(a)) };
}

// Junta os hosts de um grupo novo num círculo pequeno onde eles já estavam (na média das posições),
// afastado da ORGAO para o grupo não ficar por cima dela
export function gather(ids, positions) {
  const pts = ids.map((id) => positions[id]).filter(isPoint);
  if (!pts.length) return {};
  const center = isPoint(positions.center) ? positions.center : { x: 0, y: 0 };
  let cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  let cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const r = clusterRadius(ids.length);
  const minDist = CENTER_RADIUS + r + GROUP_PAD + 140;
  const d = Math.hypot(cx - center.x, cy - center.y);
  if (d < minDist) {
    const a = d > 1 ? Math.atan2(cy - center.y, cx - center.x) : -Math.PI / 2;
    cx = center.x + minDist * Math.cos(a);
    cy = center.y + minDist * Math.sin(a);
  }
  const out = {};
  ids.forEach((id, i) => {
    const b = (i / ids.length) * 2 * Math.PI - Math.PI / 2;
    out[id] = { x: Math.round(cx + r * Math.cos(b)), y: Math.round(cy + r * Math.sin(b)) };
  });
  return out;
}

export function bounds(positions, groupCircles = []) {
  const boxes = [];
  for (const [key, p] of Object.entries(positions)) {
    if (!isPoint(p)) continue;
    const w = key === "center" ? CENTER_RADIUS : NODE_HALF.w;
    const h = key === "center" ? CENTER_RADIUS : NODE_HALF.h;
    boxes.push([p.x - w, p.y - h, p.x + w, p.y + h]);
  }
  for (const c of groupCircles) boxes.push([c.cx - c.r, c.cy - c.r - 24, c.cx + c.r, c.cy + c.r]);
  if (!boxes.length) return { minX: -100, minY: -100, maxX: 100, maxY: 100 };
  return {
    minX: Math.min(...boxes.map((b) => b[0])), minY: Math.min(...boxes.map((b) => b[1])),
    maxX: Math.max(...boxes.map((b) => b[2])), maxY: Math.max(...boxes.map((b) => b[3])),
  };
}

export function fitView(box, width, height, margin = 32) {
  const w = Math.max(1, box.maxX - box.minX);
  const h = Math.max(1, box.maxY - box.minY);
  const k = clampZoom(Math.min((width - margin * 2) / w, (height - margin * 2) / h, 1.2));
  return {
    k,
    x: width / 2 - ((box.minX + box.maxX) / 2) * k,
    y: height / 2 - ((box.minY + box.maxY) / 2) * k,
  };
}

// Zoom mantendo parado o ponto da tela (mx, my) — o que fica debaixo do cursor
export function zoomAt(view, mx, my, factor) {
  const k = clampZoom(view.k * factor);
  const r = k / view.k;
  return { k, x: mx - (mx - view.x) * r, y: my - (my - view.y) * r };
}

export function centerOn(point, view, width, height) {
  return { ...view, x: width / 2 - point.x * view.k, y: height / 2 - point.y * view.k };
}

// ── Grupos (gravados no banco; cada host fica em no máximo um grupo) ─────────────────────────────

export const groupOf = (groups, hostId) => groups.find((g) => g.hostIds.includes(hostId)) ?? null;

// Grupos do banco (por hostname) → grupos do mapa (por id do host). Hostname que não está mais no
// Zabbix continua gravado no grupo, só não aparece.
export function groupsFromServer(serverGroups, hosts) {
  const idByName = new Map(hosts.map((h) => [String(h.hostname).toUpperCase(), h.id]));
  return (serverGroups ?? []).map((g) => ({
    id: g.id, name: g.name, color: g.color, prefix: g.prefix ?? null,
    hostIds: g.hostnames.map((n) => idByName.get(String(n).toUpperCase())).filter((id) => id != null),
  }));
}

// ── Switches (vêm do Zabbix pela tabela MAC; não ficam no banco) ─────────────────────────────────

export const SWITCH_COLOR = "#0f766e";
export const SWITCH_OFFLINE_COLOR = "#64748b";
export const switchGroupId = (switchId) => `sw:${switchId}`;
export const isSwitchGroup = (g) => g?.kind === "switch";

export const splitGroupId = (groupId, switchId) => `${groupId}@sw:${switchId}`;
const isSwBubble = (b) => typeof b === "string" && b.includes("sw:");

// Hierarquia do mapa: ORGAO → switch → grupos de setor → computadores. Cada switch com computador achado
// numa porta vira uma bolha ligada à ORGAO (entra como uma "rede" do mapa, com networkId "sw:<id>" nos
// computadores dele); o grupo de setor que tem computadores em switches diferentes aparece uma vez em cada
// um ("<grupo>@sw:<id>", baseId = o grupo de verdade). Computador sem switch fica como antes (no grupo, na
// ORGAO ou na rede da faixa de IP). Os grupos inteiros continuam valendo para a cor, o filtro e a ficha.
export function mapLayout(groups, switches, hosts, networks = []) {
  const swOf = new Map();
  for (const h of hosts) if (h.switchPort?.switchId != null) swOf.set(h.id, h.switchPort.switchId);
  const used = new Set(swOf.values());
  const swNets = (switches ?? []).filter((s) => used.has(s.id)).map((s) => ({
    id: switchGroupId(s.id), kind: "switch", switchId: s.id, name: s.name, cidrs: [],
    color: s.status === "offline" ? SWITCH_OFFLINE_COLOR : SWITCH_COLOR,
  }));
  const layoutHosts = swOf.size ? hosts.map((h) => (swOf.has(h.id) ? { ...h, networkId: switchGroupId(swOf.get(h.id)) } : h)) : hosts;
  const layoutGroups = [];
  for (const g of groups) {
    const parts = new Map();
    for (const id of g.hostIds) {
      const k = swOf.get(id) ?? null;
      parts.set(k, [...(parts.get(k) ?? []), id]);
    }
    for (const [sw, ids] of parts) {
      layoutGroups.push(sw == null ? { ...g, hostIds: ids } : { ...g, id: splitGroupId(g.id, sw), baseId: g.id, switchId: sw, hostIds: ids });
    }
  }
  return { groups: layoutGroups, networks: [...networks, ...swNets], hosts: layoutHosts };
}

// Em que bolha cada computador está: { idDoHost: "7" | "7@sw:12" | "sw:12" (no switch, sem grupo) }
export function bubbleIndex(groups, hosts = []) {
  const out = Object.fromEntries(groups.flatMap((g) => g.hostIds.map((id) => [id, String(g.id)])));
  for (const h of hosts) if (out[h.id] == null && isSwBubble(h.networkId)) out[h.id] = h.networkId;
  return out;
}

// Computador que entrou ou saiu de um switch (o Zabbix achou a porta, ou ele mudou de lugar) perde a
// posição salva: vai para perto dos outros da bolha nova, ou o withDefaults o põe no lugar automático
// (bolha nova inteira). Mudança entre grupos de setor fora dos switches é da pessoa e já é tratada na tela.
// before = índice salvo da última vez; null = mapa salvo antes dos switches existirem.
export function relocateSwitchMoves(positions, before, groups, hosts = []) {
  if (!positions) return positions;
  const now = bubbleIndex(groups, hosts);
  const existed = new Set(Object.values(before ?? {}));
  const out = { ...positions };
  const moved = [];
  for (const id of new Set([...Object.keys(now), ...Object.keys(before ?? {})])) {
    const a = before ? before[id] ?? null : null;
    const b = now[id] ?? null;
    if (before ? a !== b && (isSwBubble(a) || isSwBubble(b)) : isSwBubble(b)) moved.push([id, b]);
  }
  if (!moved.length) return positions;
  const movedIds = new Set(moved.map(([id]) => id));
  for (const [id] of moved) delete out[id];
  const peersOf = new Map();
  for (const [id, b] of moved) {
    if (!b) continue;
    if (!peersOf.has(b)) {
      peersOf.set(b, Object.keys(now).filter((h) => now[h] === b && !movedIds.has(h) && isPoint(out[h])).map((h) => out[h]));
    }
    const peers = peersOf.get(b);
    if (existed.has(b) && peers.length) {
      out[id] = placeInGroup(peers);
      peers.push(out[id]);
    } else {
      delete out[hubKey(b)];
    }
  }
  return out;
}

export const hostnamesOf = (hostIds, hosts) => {
  const byId = new Map(hosts.map((h) => [h.id, h.hostname]));
  return hostIds.map((id) => byId.get(id)).filter(Boolean);
};

// ── Salvo no navegador, por usuário ──────────────────────────────────────────────────────────────

export const storageKey = (userId) => `${STORAGE_PREFIX}:${userId ?? "anon"}`;

export function sanitizeState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const positions = {};
  if (raw.positions && typeof raw.positions === "object") {
    for (const [k, p] of Object.entries(raw.positions)) if (isPoint(p)) positions[k] = { x: p.x, y: p.y };
  }
  const seen = new Set();
  const groups = Array.isArray(raw.groups) ? raw.groups
    .filter((g) => g && typeof g.id === "string" && typeof g.name === "string" && typeof g.color === "string")
    .map((g) => {
      const hostIds = (Array.isArray(g.hostIds) ? g.hostIds : []).filter((id) => Number.isInteger(id) && !seen.has(id));
      hostIds.forEach((id) => seen.add(id));
      return { id: g.id, name: g.name.slice(0, 40), color: g.color, hostIds };
    }) : [];
  const v = raw.view;
  const view = v && finite(v.x) && finite(v.y) && finite(v.k) ? { x: v.x, y: v.y, k: clampZoom(v.k) } : null;
  const bubbles = raw.bubbles && typeof raw.bubbles === "object"
    ? Object.fromEntries(Object.entries(raw.bubbles).filter(([, b]) => typeof b === "string"))
    : null;
  return { positions, groups, view, prefs: sanitizePrefs(raw.prefs), ...(bubbles ? { bubbles } : {}) };
}

// Jeito de ver o mapa (só o mapa existe; a visualização "padrão" com painel lateral saiu)
export const COLOR_BY = ["status", "security", "disk", "ram", "os", "uptime", "group"];
export const DEFAULT_PREFS = { colorBy: "status", collapsed: [], tv: false, minimap: true };

export function sanitizePrefs(raw) {
  return {
    colorBy: COLOR_BY.includes(raw?.colorBy) ? raw.colorBy : "status",
    collapsed: Array.isArray(raw?.collapsed) ? [...new Set(raw.collapsed.filter((id) => Number.isInteger(id) || /^(\d+@)?sw:\d+$/.test(id)))] : [],
    tv: raw?.tv === true,
    minimap: raw?.minimap !== false,
  };
}

export function loadMapState(userId, storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(storageKey(userId));
    return raw ? sanitizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveMapState(userId, state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(storageKey(userId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearMapState(userId, storage = globalThis.localStorage) {
  try { storage?.removeItem(storageKey(userId)); } catch { /* armazenamento bloqueado: nada a limpar */ }
}
