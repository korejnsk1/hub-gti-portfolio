// Fechar uma janela clicando no fundo escuro sem perder o que foi preenchido nela.
//   <div className="fixed inset-0 …" {...backdropClose(onClose, { keep: true })}>
// - O clique precisa começar e terminar no fundo: selecionar o texto de um campo e soltar o mouse
//   fora da janela não a fecha.
// - Depois que algum campo é editado (o evento de mudança sobe até o fundo), o clique fora não fecha
//   mais; com `keep`, nunca fecha (formulários, inclusive os que mudam por botões, como listas de
//   campos). Nesses casos a janela só "balança" e fecha pelo Cancelar/X.
// O estado fica no próprio elemento (data-*), então serve também em janelas montadas inline, sem hook.

function nudge(el) {
  if (!el) return;
  el.classList.remove("modal-nudge");
  void el.offsetWidth; // reinicia a animação a cada clique
  el.classList.add("modal-nudge");
}

export default function backdropClose(onClose, { keep = false, disabled = false } = {}) {
  return {
    onMouseDown: (e) => { e.currentTarget.dataset.pressed = e.target === e.currentTarget ? "1" : ""; },
    onChange: (e) => { e.currentTarget.dataset.edited = "1"; },
    onClick: (e) => {
      if (e.target !== e.currentTarget) return;
      const started = e.currentTarget.dataset.pressed === "1";
      e.currentTarget.dataset.pressed = "";
      if (!started || disabled) return;
      if (keep || e.currentTarget.dataset.edited === "1") { nudge(e.currentTarget.firstElementChild); return; }
      onClose();
    },
  };
}
