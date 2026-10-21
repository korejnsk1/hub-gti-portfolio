import { useEffect, useRef, useState } from "react";

// Painel suspenso ancorado a um botão. Fecha ao clicar fora ou apertar Esc.
//   <Popover trigger={({ open, toggle }) => <button onClick={toggle}>…</button>}>conteúdo</Popover>
// `side="top"` abre para cima (para gatilhos na base de um painel com overflow oculto, como o campo de
// mensagem do chat, onde abrir para baixo deixaria o conteúdo fora da área visível).
// `keepOnEdit` (popovers com formulário): depois que algum campo é editado, o clique fora não fecha
// mais — só o Esc, o próprio botão ou a ação do formulário —, para não perder o que foi digitado.

export default function Popover({ trigger, children, align = "left", side = "bottom", width = "w-80", className = "", keepOnEdit = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const edited = useRef(false);

  useEffect(() => {
    if (!open) { edited.current = false; return undefined; }
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target) && !(keepOnEdit && edited.current)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, keepOnEdit]);

  return (
    <div className={`relative ${className}`} ref={ref}>
      {trigger({ open, toggle: () => setOpen((v) => !v), close: () => setOpen(false) })}
      {open && (
        <div onChange={() => { edited.current = true; }} style={{ transformOrigin: side === "top" ? "bottom" : "top" }} className={`motion-pop absolute z-30 ${side === "top" ? "bottom-full mb-2" : "mt-2"} ${width} ${align === "right" ? "right-0" : "left-0"} rounded-xl border border-slate-200 bg-white p-4 shadow-card-md dark:border-gray-700 dark:bg-gray-800`}>
          {typeof children === "function" ? children({ close: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}
