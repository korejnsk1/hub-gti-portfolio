// Ordenação das listas de "Média por..." (técnico/categoria/núcleo/setor) — puramente
// client-side, já que os dados do período já estão todos carregados em fbData
export function sortRankRows(rows, sort, nameKey) {
  const sorted = [...(rows || [])];
  switch (sort) {
    case "rating_asc": sorted.sort((a, b) => a.avgRating - b.avgRating || b.total - a.total); break;
    case "total_desc": sorted.sort((a, b) => b.total - a.total || b.avgRating - a.avgRating); break;
    case "total_asc":  sorted.sort((a, b) => a.total - b.total || b.avgRating - a.avgRating); break;
    case "name_asc":   sorted.sort((a, b) => String(a[nameKey]).localeCompare(String(b[nameKey]), "pt-BR")); break;
    case "rating_desc":
    default:           sorted.sort((a, b) => b.avgRating - a.avgRating || b.total - a.total);
  }
  return sorted;
}
