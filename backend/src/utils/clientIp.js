// req.ip já considera o X-Forwarded-For conforme o "trust proxy" do app. O prefixo ::ffff:
// aparece quando um IPv4 chega por socket IPv6 e só atrapalha a leitura na auditoria.
export function clientIp(req) {
  const ip = req.ip || req.socket?.remoteAddress || "";
  if (!ip) return null;
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}
