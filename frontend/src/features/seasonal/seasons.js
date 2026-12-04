// Temas de época: ligam e desligam sozinhos pela data em Manaus (UTC-4, sem horário de verão).
// Para um tema novo, acrescente a janela aqui e a aparência em SeasonalDecor/index.css.
export const SEASONS = [
  { id: "natal", label: "Tema de Natal", from: [12, 1], to: [12, 31] },
];

const MANAUS_OFFSET_MS = 4 * 60 * 60 * 1000;

function manausMonthDay(date) {
  const d = new Date(date.getTime() - MANAUS_OFFSET_MS);
  return [d.getUTCMonth() + 1, d.getUTCDate()];
}

const key = ([m, d]) => m * 100 + d;

export function activeSeason(date = new Date(), seasons = SEASONS) {
  const today = key(manausMonthDay(date));
  return seasons.find((s) => {
    const from = key(s.from), to = key(s.to);
    // Janela que vira o ano (ex.: 20/12 a 06/01)
    return from <= to ? today >= from && today <= to : today >= from || today <= to;
  }) ?? null;
}

export const seasonOffKey = (id) => `hd_season_off:${id}`;
