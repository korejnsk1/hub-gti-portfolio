import { createContext, createElement, useContext, useEffect, useState } from "react";
import { activeSeason, seasonOffKey } from "./seasons";

const isOff = (season) => !season || localStorage.getItem(seasonOffKey(season.id)) === "1";
const SeasonContext = createContext({ season: null, on: false, toggle: () => {} });

// Marca <html data-season="natal"> enquanto o tema vale: a paleta inteira troca pelas variáveis do
// index.css. Reconfere a data de hora em hora, então quem deixa a aba aberta na virada de 31/12 perde
// o tema sozinho. Cada pessoa pode desligar (fica no navegador).
export function SeasonProvider({ children }) {
  const [season, setSeason] = useState(() => activeSeason());
  const [off, setOff] = useState(() => isOff(activeSeason()));

  useEffect(() => {
    const t = setInterval(() => {
      const s = activeSeason();
      setSeason(s);
      setOff(isOff(s));
    }, 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const on = !!season && !off;
  useEffect(() => {
    const root = document.documentElement;
    if (on) root.dataset.season = season.id; else delete root.dataset.season;
  }, [on, season?.id]);

  const toggle = () => {
    if (!season) return;
    const k = seasonOffKey(season.id);
    if (off) localStorage.removeItem(k); else localStorage.setItem(k, "1");
    setOff(!off);
  };

  return createElement(SeasonContext.Provider, { value: { season, on, toggle } }, children);
}

export function useSeason() {
  return useContext(SeasonContext);
}
