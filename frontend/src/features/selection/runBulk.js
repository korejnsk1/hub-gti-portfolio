// Executa uma ação sobre vários itens reaproveitando as chamadas e regras que já existem no
// servidor (cada item é validado como se fosse feito um a um). Poucas chamadas em paralelo, para
// não sobrecarregar. O worker pode devolver { skip: "motivo" } quando a ação não se aplica ao item.
//
// Resultado: [{ item, status: "ok" | "skipped" | "failed", reason?, error? }] na ordem dos itens.

export async function runBulk(items, worker, { concurrency = 3 } = {}) {
  const results = new Array(items.length);
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const index = next++;
      const item = items[index];
      try {
        const r = await worker(item);
        results[index] = r?.skip ? { item, status: "skipped", reason: r.skip } : { item, status: "ok" };
      } catch (e) {
        results[index] = { item, status: "failed", error: e.response?.data?.error || e.message || "Erro" };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
  return results;
}

export function summarize(results) {
  const by = (s) => results.filter((r) => r.status === s);
  return { ok: by("ok"), skipped: by("skipped"), failed: by("failed") };
}
