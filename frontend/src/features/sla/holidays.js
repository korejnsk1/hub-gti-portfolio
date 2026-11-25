// Sugestão de feriados para o expediente do SLA. O ADMIN confere e edita a lista antes de salvar: pontos
// facultativos e datas decretadas no ano entram à mão.

const pad = (n) => String(n).padStart(2, "0");

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em UTC
export function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const FIXED = [
  ["01-01", "Confraternização Universal"], ["04-21", "Tiradentes"], ["05-01", "Dia do Trabalho"],
  ["09-05", "Elevação do Amazonas à categoria de Província"], ["09-07", "Independência do Brasil"],
  ["10-12", "Nossa Senhora Aparecida"], ["10-24", "Aniversário de Manaus"], ["11-02", "Finados"],
  ["11-15", "Proclamação da República"], ["11-20", "Dia da Consciência Negra"],
  ["12-08", "Nossa Senhora da Conceição"], ["12-25", "Natal"],
];

export function suggestedHolidays(year) {
  const goodFriday = (y) => {
    const d = new Date(easter(y).getTime() - 2 * 86400000);
    return { date: `${y}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, name: "Sexta-feira Santa", yearly: false };
  };
  return [...FIXED.map(([md, name]) => ({ date: `${year}-${md}`, name, yearly: true })), goodFriday(year), goodFriday(year + 1)];
}

const sameDay = (a, b) => a.date === b.date || ((a.yearly || b.yearly) && a.date.slice(5) === b.date.slice(5));

// Junta a sugestão à lista atual sem repetir datas
export function mergeHolidays(current, extra) {
  const out = [...current];
  extra.forEach((h) => { if (!out.some((x) => sameDay(x, h))) out.push(h); });
  return sortHolidays(out);
}

export const sortHolidays = (list) => [...list].sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)) || a.date.localeCompare(b.date));
