// Regras puras da visualização do mapa: quanto detalhe mostrar em cada zoom, as cores por critério,
// grupos recolhidos e as contas do minimapa.

// ── Níveis de detalhe ─────────────────────────────────────────────────────────────────────────────
// Longe: só um ponto colorido (com os sinais de manutenção/segurança); no meio: ponto e hostname;
// perto: o cartão completo com IP e acessórios.
export const LOD = { dot: 0.35, name: 0.6 };
export const detailLevel = (k) => (k < LOD.dot ? "dot" : k < LOD.name ? "name" : "full");

// ── Cores por critério ────────────────────────────────────────────────────────────────────────────
export const TONE = { green: "#10b981", amber: "#f59e0b", red: "#ef4444", gray: "#94a3b8", blue: "#3b82f6", dark: "#475569" };

// "3d 4h" → 76; "12h" → 12; "40min" → 0.67 (o backend já manda formatado)
export function uptimeHours(text) {
  if (!text) return null;
  const d = /(\d+)\s*d/.exec(text);
  const h = /(\d+)\s*h/.exec(text);
  const m = /(\d+)\s*min/.exec(text);
  if (!d && !h && !m) return null;
  return (d ? Number(d[1]) * 24 : 0) + (h ? Number(h[1]) : 0) + (m ? Number(m[1]) / 60 : 0);
}

export function diskPct(host) {
  const d = host.disk;
  return d?.total > 0 ? Math.round((d.used / d.total) * 100) : null;
}

// Suporte da Microsoft: Windows 10 sem atualizações desde 14/10/2025; Server 2016 até 12/01/2027
export function osClass(os) {
  const s = String(os ?? "");
  if (!s) return { tone: "gray", short: null };
  if (/windows 11/i.test(s)) return { tone: "green", short: "Win 11" };
  if (/windows 10/i.test(s)) return { tone: "red", short: "Win 10" };
  if (/windows (7|8|xp|vista)/i.test(s)) return { tone: "red", short: /windows (\S+)/i.exec(s)[0].replace(/windows/i, "Win") };
  if (/server 20(19|22|25)/i.test(s)) return { tone: "green", short: `Srv ${/20\d\d/.exec(s)[0]}` };
  if (/server 2016/i.test(s)) return { tone: "amber", short: "Srv 2016" };
  if (/server 20(03|08|12)/i.test(s)) return { tone: "red", short: `Srv ${/20\d\d/.exec(s)[0]}` };
  if (/linux/i.test(s)) return { tone: "blue", short: "Linux" };
  return { tone: "gray", short: null };
}

const STATUS_TONE = { online: "green", warning: "amber", offline: "gray" };

export const COLOR_MODES = [
  { key: "status", label: "Situação", legend: [["green", "Online"], ["amber", "Com alerta grave"], ["gray", "Offline"], ["dark", "Sem contato 24h+"]] },
  { key: "security", label: "Segurança", legend: [["green", "Sem aviso"], ["amber", "Atenção ou média"], ["red", "Alta ou desastre"]] },
  { key: "disk", label: "Disco", legend: [["green", "Até 74%"], ["amber", "75% a 89%"], ["red", "90% ou mais"], ["gray", "Sem dado"]] },
  { key: "ram", label: "Memória", legend: [["red", "4 GB ou menos"], ["amber", "Até 8 GB"], ["green", "Mais de 8 GB"], ["gray", "Sem dado"]] },
  { key: "os", label: "Sistema", legend: [["green", "Com suporte"], ["amber", "Suporte acabando"], ["red", "Sem suporte"], ["blue", "Linux"], ["gray", "Sem dado"]] },
  { key: "uptime", label: "Tempo ligado", legend: [["green", "Menos de 7 dias"], ["amber", "7 a 30 dias"], ["red", "Mais de 30 dias"], ["gray", "Desligado"]] },
  { key: "group", label: "Grupo", legend: [] },
];
export const colorModeKeys = COLOR_MODES.map((m) => m.key);

// Cor do computador e um valor curto para mostrar junto (ex.: "92%", "4 GB", "Win 10", "34d")
export function colorOf(host, mode, { signals = null, group = null } = {}) {
  const tone = (t, value = null) => ({ color: TONE[t], tone: t, value });
  switch (mode) {
    case "security": {
      const worst = signals?.worst ?? 0;
      if (!signals?.open?.length) return tone("green");
      return tone(worst >= 4 ? "red" : "amber", `${signals.open.length} aviso${signals.open.length > 1 ? "s" : ""}`);
    }
    case "disk": {
      const p = diskPct(host);
      if (p == null) return tone("gray");
      return tone(p >= 90 ? "red" : p >= 75 ? "amber" : "green", `${p}%`);
    }
    case "ram": {
      if (!host.ram) return tone("gray");
      return tone(host.ram <= 4 ? "red" : host.ram <= 8 ? "amber" : "green", `${host.ram} GB`);
    }
    case "os": {
      const c = osClass(host.os);
      return tone(c.tone, c.short);
    }
    case "uptime": {
      const h = host.status === "offline" ? null : uptimeHours(host.uptime);
      if (h == null) return tone("gray");
      const days = Math.floor(h / 24);
      return tone(h >= 30 * 24 ? "red" : h >= 7 * 24 ? "amber" : "green", days ? `${days}d` : `${Math.round(h)}h`);
    }
    case "group":
      return group ? { color: group.color, tone: null, value: null } : tone("gray");
    default:
      return tone(host.stale ? "dark" : STATUS_TONE[host.status] ?? "gray");
  }
}

// Quantos computadores em cada cor da legenda (para a legenda dizer "Win 10 · 7")
export function legendCounts(hosts, mode, ctxOf) {
  const out = {};
  for (const h of hosts) {
    const t = colorOf(h, mode, ctxOf(h)).tone;
    if (t) out[t] = (out[t] ?? 0) + 1;
  }
  return out;
}

// ── Grupos recolhidos ─────────────────────────────────────────────────────────────────────────────
export const toggleCollapsed = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

// Computadores escondidos dentro de grupos recolhidos
export function hiddenHosts(groups, collapsed) {
  const set = new Set(collapsed);
  return new Set(groups.filter((g) => set.has(g.id)).flatMap((g) => g.hostIds));
}

// Resumo da bolha de um grupo recolhido
export function groupSummary(group, hostsById, signals) {
  const members = group.hostIds.map((id) => hostsById.get(id)).filter(Boolean);
  return {
    total: members.length,
    offline: members.filter((h) => h.status === "offline").length,
    stale: members.filter((h) => h.stale).length,
    maintenance: members.filter((h) => signals[h.id]?.maintenance).length,
    security: members.filter((h) => signals[h.id]?.open?.length).length,
  };
}

// ── Minimapa ──────────────────────────────────────────────────────────────────────────────────────
// Escala o retângulo do mundo (box) para caber no minimapa de w × h, centralizado
export function miniTransform(box, w, h, pad = 6) {
  const bw = Math.max(1, box.maxX - box.minX);
  const bh = Math.max(1, box.maxY - box.minY);
  const s = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
  return { s, ox: (w - bw * s) / 2 - box.minX * s, oy: (h - bh * s) / 2 - box.minY * s };
}

// O que a tela mostra agora, em coordenadas do mundo
export function visibleRect(view, size) {
  return { x: -view.x / view.k, y: -view.y / view.k, w: size.width / view.k, h: size.height / view.k };
}

// Ponto do minimapa (px dentro dele) → ponto do mundo
export const miniToWorld = (t, mx, my) => ({ x: (mx - t.ox) / t.s, y: (my - t.oy) / t.s });
