// Distribui os eventos que cruzam uma semana em barras (colunas 0-6 + linha de empilhamento),
// no estilo de visão mensal de calendário. Eventos de vários dias viram uma barra contínua.
export function layoutWeekBars(week, events) {
  const weekStart = week[0];
  const weekEnd = week[6];

  const items = events
    .filter((ev) => ev.endDate >= weekStart && ev.startDate <= weekEnd)
    .map((ev) => {
      const s = ev.startDate < weekStart ? weekStart : ev.startDate;
      const e = ev.endDate > weekEnd ? weekEnd : ev.endDate;
      return {
        ev,
        startCol: Math.round((s - weekStart) / 86400000),
        endCol: Math.round((e - weekStart) / 86400000),
        clippedStart: ev.startDate < weekStart,
        clippedEnd: ev.endDate > weekEnd,
      };
    })
    .sort((a, b) => a.startCol - b.startCol || (b.endCol - b.startCol) - (a.endCol - a.startCol));

  const rowEnds = [];
  for (const item of items) {
    let row = rowEnds.findIndex((end) => end < item.startCol);
    if (row === -1) { row = rowEnds.length; rowEnds.push(item.endCol); } else rowEnds[row] = item.endCol;
    item.row = row;
  }
  return items;
}
