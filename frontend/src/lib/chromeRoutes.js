const CHROME_PREFIXES = ["/perfil", "/meus-chamados", "/painel", "/setor"];

export function isChromeRoute(pathname) {
  return CHROME_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
