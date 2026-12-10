import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";

// TLS do LDAPS. O controlador costuma ter certificado de uma CA interna do próprio domínio (AD CS), que o
// Node não conhece: a CA vai colada em Sistema › Zabbix / AD (AD_CA_CERT, PEM) e soma com as CAs públicas.

const PEM_RE = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/g;

// Copiado do terminal do Windows, o PEM chega com as linhas juntas por espaços (largura da janela) e o
// OpenSSL recusa: o Base-64 é refeito em linhas de 64. Base-64 puro, sem cabeçalho, também vale.
function rewrap(b64) {
  const body = b64.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+=*$/.test(body)) throw new Error("Certificado da CA inválido");
  return `-----BEGIN CERTIFICATE-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----`;
}

// Texto com um ou mais certificados PEM → lista normalizada; erro se algum bloco não for certificado
export function parseCaBundle(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return [];
  if (/-----BEGIN PKCS7-----/.test(raw)) throw new Error("Esse arquivo é .p7b: exporte só o certificado da CA como X.509 em Base-64 (.cer)");
  const bodies = [...raw.matchAll(PEM_RE)].map((m) => m[1]);
  if (!bodies.length) {
    if (/^[A-Za-z0-9+/=\s]+$/.test(raw) && raw.replace(/\s+/g, "").length > 200) bodies.push(raw);
    else throw new Error("Cole o certificado em Base-64 (PEM), começando por -----BEGIN CERTIFICATE-----");
  }
  return bodies.map((b64) => {
    const pem = rewrap(b64);
    try {
      return new crypto.X509Certificate(pem).toString().trim();
    } catch {
      throw new Error("Certificado da CA inválido");
    }
  });
}

const cn = (dn) => /(?:^|\n)CN=([^\n]+)/.exec(dn ?? "")?.[1] ?? dn ?? null;

export function describeCa(text) {
  try {
    return parseCaBundle(text).map((pem) => {
      const c = new crypto.X509Certificate(pem);
      return { subject: cn(c.subject), issuer: cn(c.issuer), validTo: new Date(c.validTo).toISOString(), fingerprint: c.fingerprint256, ca: c.ca };
    });
  } catch {
    return [];
  }
}

// Para onde conectar. Com o IP do controlador preenchido (o backend nem sempre resolve nomes .local), a conexão
// vai ao IP, mas o certificado continua conferido pelo nome do Servidor (name)
export function adEndpoint(cfg) {
  const u = new URL(cfg.server);
  const name = u.hostname;
  const port = Number(u.port || 636);
  const connectHost = String(cfg.serverIp ?? "").trim() || name;
  return { name, port, connectHost, url: `ldaps://${net.isIPv6(connectHost) ? `[${connectHost}]` : connectHost}:${port}` };
}

export function adTlsOptions(cfg) {
  const extra = parseCaBundle(cfg.caCert);
  const { name } = adEndpoint(cfg);
  return {
    rejectUnauthorized: cfg.verifyTls,
    minVersion: "TLSv1.2",
    ...(extra.length ? { ca: [...tls.rootCertificates, ...extra] } : {}),
    ...(net.isIP(name) ? {} : { servername: name }),
    checkServerIdentity: (_host, cert) => tls.checkServerIdentity(name, cert),
  };
}

// Nome que o backend não resolve: o caminho é preencher o IP do controlador
export function unreachable(err, host) {
  if (/ENOTFOUND|EAI_AGAIN/.test(`${err?.code ?? ""} ${err?.message ?? ""}`)) {
    return { code: "AD_DNS", error: `O backend não encontrou o endereço de ${host}: preencha o IP do controlador em Sistema › Zabbix / AD` };
  }
  return null;
}

// Erro de TLS → mensagem para quem configura. names = nomes do certificado do servidor, se conhecidos.
export function tlsProblem(err, host, names = null) {
  const code = err?.code ?? "";
  const msg = String(err?.message ?? "");
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID" || /altnames/i.test(msg)) {
    const dns = names ?? [...msg.matchAll(/DNS:([^\s,]+)/g)].map((m) => m[1]);
    return {
      code: "AD_TLS_NAME",
      error: dns.length
        ? `O certificado do controlador é de ${dns.join(", ")}, não de ${host}. Use em Servidor: ldaps://${dns[0]}:636`
        : `O certificado do controlador não é de ${host}: use em Servidor o nome completo do controlador`,
    };
  }
  if (/CERT_HAS_EXPIRED/.test(code + msg)) return { code: "AD_TLS_EXPIRED", error: "O certificado do controlador de domínio está vencido" };
  if (/UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED|UNABLE_TO_GET_ISSUER_CERT|unable to verify|self[- ]signed/i.test(code + msg)) {
    return { code: "AD_TLS_CA", error: "A autoridade certificadora do controlador não é conhecida: cole o certificado da CA do domínio em Sistema › Zabbix / AD" };
  }
  return null;
}

// Só o aperto de mão TLS (sem senha): diz se o HUB confia no controlador e de quem é o certificado
export function probeAdTls(cfg, timeoutMs = 8000) {
  const { name: host, port, connectHost } = adEndpoint(cfg);
  const via = connectHost !== host ? ` (${connectHost})` : "";
  let options;
  try {
    options = adTlsOptions(cfg);
  } catch (err) {
    return Promise.resolve({ ok: false, code: "AD_CA_INVALID", error: err.message, host, port });
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve({ host, ip: connectHost !== host ? connectHost : null, port, ...r }); } };
    const socket = tls.connect({ ...options, host: connectHost, port, rejectUnauthorized: false, timeout: timeoutMs }, () => {
      const c = socket.getPeerCertificate();
      const names = [...String(c.subjectaltname ?? "").matchAll(/DNS:([^\s,]+)/g)].map((m) => m[1]);
      const cert = { subject: c.subject?.CN ?? null, names, issuer: c.issuer?.CN ?? null, validTo: c.valid_to ? new Date(c.valid_to).toISOString() : null };
      socket.end();
      const identity = tls.checkServerIdentity(host, c);
      // Os dois problemas de uma vez (CA desconhecida e nome errado), para não corrigir um e cair no outro
      const found = [
        !socket.authorized && tlsProblem({ code: String(socket.authorizationError ?? "") }, host, names),
        identity && tlsProblem(identity, host, names),
      ].filter((p, i, all) => p && all.findIndex((q) => q && q.code === p.code) === i);
      const problem = found.length ? { code: found[0].code, error: found.map((p) => p.error).join(". Além disso: ") } : null;
      if (problem && cfg.verifyTls) return finish({ ok: false, ...problem, cert });
      finish({ ok: true, cert, warning: problem?.error ?? null });
    });
    socket.on("error", (err) => finish({ ok: false, ...(unreachable(err, host) ?? { code: "AD_UNREACHABLE", error: `Não foi possível conectar em ${host}${via}:${port} (${err.code ?? err.message})` }) }));
    socket.on("timeout", () => { socket.destroy(); finish({ ok: false, code: "AD_UNREACHABLE", error: `Sem resposta de ${host}${via}:${port}` }); });
  });
}
