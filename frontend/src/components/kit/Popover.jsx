import { useEffect, useRef, useState } from "react";

// Painel suspenso ancorado a um botão. Fecha ao clicar fora ou apertar Esc.
//   <Popover trigger={({ open, toggle }) => <button onClick={toggle}>…</button>}>conteúdo</Popover>

export default function Popover({ trigger, children, align = "left", width = "w-80", className = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={`relative ${className}`} ref={ref}>
      {trigger({ open, toggle: () => setOpen((v) => !v), close: () => setOpen(false) })}
      {open && (
        <div className={`absolute z-30 mt-2 ${width} ${align === "right" ? "right-0" : "left-0"} rounded-xl border border-slate-200 bg-white p-4 shadow-card-md dark:border-gray-700 dark:bg-gray-800`}>
          {typeof children === "function" ? children({ close: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}
