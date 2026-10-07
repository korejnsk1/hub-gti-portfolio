import { OS_CACHE_KEY, OS_FILTERS_KEY } from "./constants";

export function loadSavedFilters() {
  try {
    return JSON.parse(localStorage.getItem(OS_FILTERS_KEY)) || {};
  } catch {
    return {};
  }
}

// Mostra a última lista carregada na hora (mesmo antes da requisição responder) e atualiza
// por trás — evita a tela em branco a cada visita. A lista do quadro nunca é filtrada no
// servidor (os filtros rodam no cliente), então o cache serve para qualquer combinação.
export function loadCachedOrders() {
  try {
    return JSON.parse(localStorage.getItem(OS_CACHE_KEY)) || [];
  } catch {
    return [];
  }
}

export function saveCachedOrders(orders) {
  try { localStorage.setItem(OS_CACHE_KEY, JSON.stringify(orders)); } catch { /* sem espaço/sem storage: só não usa o cache */ }
}
