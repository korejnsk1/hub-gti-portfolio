// navigator.clipboard só existe em contexto seguro (HTTPS/localhost) e pode falhar mesmo
// quando presente (ex: WebView interno do WhatsApp, iframe sem foco) — por isso sempre cai
// para o método legado (execCommand via textarea oculta) quando a API moderna falha ou nem
// está disponível. Retorna true/false conforme o texto realmente foi copiado.
export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // segue para o fallback abaixo
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
