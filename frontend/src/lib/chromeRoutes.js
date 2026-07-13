const CHROME_PREFIXES = ["/perfil", "/meus-chamados", "/painel"];

export function isChromeRoute(pathname) {
  return CHROME_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
