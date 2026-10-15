import { useEffect, useRef, useState } from "react";

// Mantém o último valor por `ms` depois de ele sumir, para dar tempo de uma animação de saída:
//   const { value, leaving } = useRetained(item, 200);   // value some só depois da saída
// Enquanto `leaving` for true, aplique a classe de saída; quando acabar, value volta a ser null.

export default function useRetained(value, ms = 200) {
  const [held, setHeld] = useState(value);
  const last = useRef(value);
  if (value != null) last.current = value;

  useEffect(() => {
    if (value != null) { setHeld(value); return undefined; }
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setHeld(null); return undefined; }
    const t = setTimeout(() => setHeld(null), ms);
    return () => clearTimeout(t);
  }, [value, ms]);

  const shown = value != null ? value : held != null ? last.current : null;
  return { value: shown, leaving: value == null && shown != null };
}
