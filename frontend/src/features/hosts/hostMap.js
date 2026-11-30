// Regras puras do mapa de hosts: disposição, círculo dos grupos, enquadramento e o que fica salvo
// no navegador. Coordenadas "do mundo" em px, com a ORGAO na origem; a tela = mundo × k + (x, y).

export const NODE_HALF = { w: 70, h: 62 };
export const CENTER_RADIUS = 72;
export const GROUP_PAD = 92;
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2.5;
const STORAGE_PREFIX = "hd:hosts-map:v1";

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const isPoint = (p) => p && finite(p.x) && finite(p.y);

export const fold = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Busca sem acento: todas as palavras digitadas precisam aparecer no hostname, IP, usuário ou setor
export function hostMatches(host, text) {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([host.hostname, host.ip, host.user, host.department, host.nucleo].join(" "));
  return words.every((w) => hay.includes(w));
}

export function toggleId(ids, id) {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
export const clampZoom = (k) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k));

// Membros de um grupo num círculo pequeno em volta do centro do grupo
function clusterRadius(n) {
  return n <= 1 ? 0 : Math.max(85, (n * 150) / (2 * Math.PI));
}

export function autoLayout(hosts, groups) {
  const ids = new Set(hosts.map((h) => h.id));
  const grouped = new Set();
  const items = [];
  for (const g of groups) {
    const members = g.hostIds.filter((id) => ids.has(id) && !grouped.has(id));
    if (!members.length) continue;
    members.forEach((id) => grouped.add(id));
    items.push({ members, radius: clusterRadius(members.length) + GROUP_PAD });
  }
  for (const h of hosts) if (!grouped.has(h.id)) items.push({ members: [h.id], radius: 80 });

  const positions = { center: { x: 0, y: 0 } };
  if (!items.length) return positions;

  const gap = 40;
  const perimeter = items.reduce((s, it) => s + it.radius * 2 + gap, 0);
  const biggest = Math.max(...items.map((it) => it.radius));
  const ring = Math.max(360, perimeter / (2 * Math.PI), CENTER_RADIUS + biggest + 90);

  let angle = -Math.PI / 2 - ((items[0].radius * 2 + gap) / perimeter) * Math.PI;
  for (const it of items) {
    const span = ((it.radius * 2 + gap) / perimeter) * 2 * Math.PI;
    const a = angle + span / 2;
    angle += span;
    const cx = ring * Math.cos(a);
    const cy = ring * Math.sin(a);
    const r = clusterRadius(it.members.length);
    it.members.forEach((id, i) => {
      const b = (i / it.members.length) * 2 * Math.PI - Math.PI / 2;
      positions[id] = { x: Math.round(cx + r * Math.cos(b)), y: Math.round(cy + r * Math.sin(b)) };
    });
  }
  return positions;
}

// Completa posições faltando (host novo, ou nada salvo) sem mexer nas que a pessoa arrumou
export function withDefaults(saved, hosts, groups) {
  const auto = autoLayout(hosts, groups);
  const out = { center: isPoint(saved?.center) ? saved.center : auto.center };
  for (const h of hosts) out[h.id] = isPoint(saved?.[h.id]) ? saved[h.id] : auto[h.id];
  return out;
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

// ── Grupos: cada host fica em no máximo um grupo, para os círculos não se misturarem ──────────────

export function setMembers(groups, groupId, hostIds) {
  const take = new Set(hostIds);
  return groups.map((g) => (g.id === groupId
    ? { ...g, hostIds: [...take] }
    : { ...g, hostIds: g.hostIds.filter((id) => !take.has(id)) }));
}

export function assignHost(groups, hostId, groupId) {
  return groups.map((g) => {
    const rest = g.hostIds.filter((id) => id !== hostId);
    return g.id === groupId ? { ...g, hostIds: [...rest, hostId] } : { ...g, hostIds: rest };
  });
}

export const groupOf = (groups, hostId) => groups.find((g) => g.hostIds.includes(hostId)) ?? null;

export const newGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Um grupo por setor com 2 ou mais hosts ainda soltos; o que já está em grupo não sai de lá
export function groupsByDepartment(hosts, groups, colors) {
  const taken = new Set(groups.flatMap((g) => g.hostIds));
  const names = new Set(groups.map((g) => g.name.toLowerCase()));
  const byDept = new Map();
  for (const h of hosts) {
    if (taken.has(h.id) || !h.department) continue;
    byDept.set(h.department, [...(byDept.get(h.department) ?? []), h.id]);
  }
  const created = [];
  for (const [dept, ids] of byDept) {
    if (ids.length < 2 || names.has(dept.toLowerCase())) continue;
    created.push({ id: newGroupId() + created.length, name: dept, color: colors[(groups.length + created.length) % colors.length], hostIds: ids });
  }
  return [...groups, ...created];
}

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
  return { positions, groups, view, prefs: sanitizePrefs(raw.prefs) };
}

export const DEFAULT_PREFS = { layout: "standard", mode: "map" };

export function sanitizePrefs(raw) {
  return {
    layout: raw?.layout === "dynamic" ? "dynamic" : "standard",
    mode: raw?.mode === "list" ? "list" : "map",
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
