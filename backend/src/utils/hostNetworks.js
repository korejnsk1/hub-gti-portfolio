import { prisma } from "../config/prisma.js";

// Redes do mapa de Hosts (faixas de IP / switch). Quem não cai em nenhuma fica na rede principal (ORGAO).

const ipToInt = (ip) => {
  const p = String(ip ?? "").trim().split(".");
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) return null;
  return p.reduce((n, x) => n * 256 + Number(x), 0);
};

// "10.0.4.0/24" → { base, bits }; IP sem /bits vale como /32. Inválido → null
export function parseCidr(text) {
  const m = /^\s*([\d.]+)(?:\/(\d{1,2}))?\s*$/.exec(String(text ?? ""));
  if (!m) return null;
  const ip = ipToInt(m[1]);
  const bits = m[2] == null ? 32 : Number(m[2]);
  if (ip == null || bits < 8 || bits > 32) return null;
  const size = 2 ** (32 - bits);
  return { base: Math.floor(ip / size) * size, bits, size };
}

export function normalizeCidr(text) {
  const c = parseCidr(text);
  if (!c) return null;
  const ip = [24, 16, 8, 0].map((s) => Math.floor(c.base / 2 ** s) % 256).join(".");
  return `${ip}/${c.bits}`;
}

export function ipInCidr(ip, cidr) {
  const n = ipToInt(ip);
  const c = typeof cidr === "string" ? parseCidr(cidr) : cidr;
  return n != null && !!c && n >= c.base && n < c.base + c.size;
}

// Rede do IP: a faixa mais específica entre todas as redes (10.0.4.0/24 ganha de 10.0.0.0/16)
export function networkForIp(ip, networks) {
  let best = null;
  let bestBits = -1;
  for (const net of networks) {
    for (const text of net.cidrs) {
      const c = parseCidr(text);
      if (c && c.bits > bestBits && ipInCidr(ip, c)) {
        best = net;
        bestBits = c.bits;
      }
    }
  }
  return best;
}

const splitCidrs = (s) => String(s ?? "").split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);

export async function listNetworks() {
  const rows = await prisma.hostNetwork.findMany({ orderBy: { name: "asc" } });
  return rows.map((n) => ({ id: n.id, name: n.name, color: n.color, cidrs: splitCidrs(n.cidrs), switchHost: n.switchHost }));
}

// Liga cada computador à sua rede (networkId null = rede principal)
export const withNetworks = (hosts, networks) => hosts.map((h) => ({ ...h, networkId: networkForIp(h.ip, networks)?.id ?? null }));
