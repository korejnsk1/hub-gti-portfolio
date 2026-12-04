// Enfeites do tema de Natal. Tudo é decorativo: aria-hidden, sem clique, e parado com
// prefers-reduced-motion (regras em index.css). Luzes só em branco quente: discreto, sem pisca-pisca colorido.

// Fio de luzes logo abaixo do topo da barra lateral. Recolhida, a barra mostra só três lâmpadas.
export function SeasonLights({ compact }) {
  const count = compact ? 3 : 9;
  return (
    <div aria-hidden className="season-lights pointer-events-none relative h-4 shrink-0">
      <svg className="absolute inset-x-0 top-0 h-3 w-full" viewBox="0 0 100 12" preserveAspectRatio="none">
        <path d={compact ? "M0 2 Q 25 10 50 2 T 100 2" : "M0 2 Q 8.33 9 16.66 2 T 33.33 2 T 50 2 T 66.66 2 T 83.33 2 T 100 2"}
          fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-x-0 top-0 flex justify-around">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="season-bulb" style={{ animationDelay: `${(i * 0.83) % 4}s`, marginTop: i % 2 ? 2 : 6 }} />
        ))}
      </div>
    </div>
  );
}

// Neve lenta e rala. `full` cobre a tela toda, acima do conteúdo e abaixo da barra lateral (z-30) e dos
// diálogos; sem ele, só o contêiner posicionado (barra lateral). Nunca recebe clique.
const FLAKES = [
  [6, 2, 16, 0], [17, 3, 21, 6], [29, 2, 18, 11], [41, 2, 24, 3], [52, 3, 19, 14], [63, 2, 22, 8],
  [74, 2, 17, 1], [85, 3, 23, 12], [94, 2, 20, 5], [12, 2, 26, 17], [47, 2, 25, 20], [80, 2, 27, 9],
];

export function SeasonSnow({ full }) {
  return (
    <div aria-hidden className={`season-snow pointer-events-none overflow-hidden ${full ? "fixed inset-0 z-20" : "absolute inset-0"}`}>
      {FLAKES.map(([left, size, dur, delay], i) => (
        <span
          key={i}
          className="season-flake absolute -top-2 rounded-full"
          style={{ left: `${left}%`, width: size + (full ? 1 : 0), height: size + (full ? 1 : 0), animationDuration: `${dur}s`, animationDelay: `-${delay}s` }}
        />
      ))}
    </div>
  );
}
