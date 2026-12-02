import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, Check, ChevronsDownUp, ChevronsUpDown, Map as MapIcon, Maximize, Minus, Monitor, Network, Plus, Router } from "lucide-react";
import { bounds, centerOn, groupCircle, groupHub, groupNetworkId, hubKey, isSwitchGroup, netKey, zoomAt } from "./hostMap";
import {
  COLOR_MODES, TONE, colorOf, detailLevel, groupSummary, hiddenHosts, miniToWorld, miniTransform, visibleRect,
} from "./hostView";
import { AccessoryIcons, HostIndicators, KIND_ICON, MaintenanceBadge, SecurityBadge, STATUS } from "./hostUi";

const DRAG_THRESHOLD = 4;
// Tracejado andando nas linhas: com muitas linhas na tela, a animação repinta o SVG inteiro a cada
// quadro e deixa o mapa pesado mesmo parado
const FLOW_MAX = 120;
// O SVG das linhas e dos círculos fica num quadrado grande em volta da origem: com overflow visível
// ele desenha além disso também, mas assim o clique na borda do círculo funciona em todo navegador
const SVG_HALF = 6000;
const DOT = 14;
const MINI = { w: 210, h: 140 };

// Tudo que flutua sobre o mapa (barras, popups) usa isto: o clique e a roda do mouse ficam nele
// em vez de mover ou dar zoom no mapa
export function Overlay({ className = "", style, children, ...rest }) {
  return (
    <div data-overlay onPointerDown={(e) => e.stopPropagation()} className={`absolute ${className}`} style={style} {...rest}>
      {children}
    </div>
  );
}

function hostLabel(host, signals, marked) {
  const s = STATUS[host.status];
  return `${host.hostname}, ${host.ip}, ${s.label}${signals?.blink ? ", problema novo no Zabbix" : signals?.flagged?.length ? ", com problema no Zabbix" : ""}${signals?.maintenance ? ", em manutenção" : ""}${signals?.open.length ? ", aviso de segurança" : ""}${marked ? ", selecionado" : ""}`;
}

// Longe e no meio do zoom: um ponto com tamanho fixo na tela (escala 1/k), com o nome no meio do zoom
// memo + handlers que recebem o id: arrastar o mapa ou outro computador não redesenha este
const HostDot = memo(function HostDot({ host, signals, pos, k, level, paint, selected, marked, dimmed, dragging, onDown, onTap, onHover }) {
  const ring = selected || marked;
  return (
    <button
      type="button"
      onPointerDown={(e) => onDown(e, host.id)}
      onClick={(e) => onTap(e, host.id)}
      onMouseEnter={() => onHover(host.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(host.id)}
      onBlur={() => onHover(null)}
      aria-pressed={ring}
      aria-label={hostLabel(host, signals, marked)}
      title={`${host.hostname} · ${host.ip}${paint.value ? ` · ${paint.value}` : ""}`}
      style={{ left: pos.x, top: pos.y, transform: `translate(-50%, -50%) scale(${1 / k})` }}
      className={`absolute flex flex-col items-center outline-none ${dragging ? "z-20 cursor-grabbing" : "cursor-pointer"} ${dimmed ? "opacity-25" : ""} ${ring ? "z-10" : ""}`}
    >
      <span className="relative flex items-center">
        <span className="absolute right-full mr-0.5"><HostIndicators signals={signals} size={11} /></span>
        <span
          className={`block rounded-full ring-2 transition ${ring ? "ring-brand-500" : "ring-white/90 dark:ring-gray-900/90"} ${host.status === "offline" && paint.tone !== "gray" && !signals?.blink ? "opacity-60" : ""} ${signals?.blink ? "host-blink-dot" : ""}`}
          style={{ width: DOT, height: DOT, backgroundColor: paint.color }}
        />
      </span>
      {level === "name" && (
        <span className="mt-0.5 max-w-[110px] truncate rounded bg-white/85 px-1 text-[10px] font-semibold leading-tight text-slate-700 dark:bg-gray-900/85 dark:text-gray-200">
          {host.hostname}
        </span>
      )}
    </button>
  );
});

// Perto: o cartão completo (IP, nome, ícone, acessórios); fora do modo "situação", a cor do critério
// vai na borda do ícone com o valor embaixo
const HostCard = memo(function HostCard({ host, signals, pos, paint, colorBy, selected, marked, dimmed, dragging, onDown, onTap, onHover }) {
  const Icon = KIND_ICON[host.kind] ?? Monitor;
  const s = STATUS[host.status];
  const highlight = selected || marked;
  const tinted = colorBy !== "status";
  return (
    <button
      type="button"
      onPointerDown={(e) => onDown(e, host.id)}
      onClick={(e) => onTap(e, host.id)}
      onMouseEnter={() => onHover(host.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(host.id)}
      onBlur={() => onHover(null)}
      aria-pressed={highlight}
      aria-label={hostLabel(host, signals, marked)}
      style={{ left: pos.x, top: pos.y }}
      className={`group absolute flex w-[132px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-xl p-1.5 text-center outline-none
        focus-visible:ring-2 focus-visible:ring-brand-500 ${dragging ? "z-20 cursor-grabbing" : "cursor-pointer"} ${dimmed ? "opacity-30" : ""} ${highlight ? "z-10" : ""}
        ${marked ? "bg-brand-500/10 ring-2 ring-brand-400/70 dark:bg-brand-400/10" : ""}`}
    >
      <span className={`rounded-md bg-white/95 px-1.5 py-0.5 leading-tight shadow-sm ring-1 dark:bg-gray-900/95 ${highlight ? "ring-brand-400 dark:ring-brand-500" : "ring-slate-200 dark:ring-gray-700"}`}>
        <span className="block font-mono text-[10.5px] text-slate-500 dark:text-gray-400">{host.ip}</span>
        <span className="block max-w-[120px] truncate text-[11px] font-semibold text-slate-800 dark:text-gray-100">{host.hostname}</span>
      </span>
      <span className="relative">
        {/* Ao lado do ícone, fora do quadrado: não apagam junto com a máquina desligada */}
        <span className="absolute right-full top-1/2 mr-1.5 -translate-y-1/2"><HostIndicators signals={signals} size={18} /></span>
        <span
          className={`relative flex h-12 w-12 items-center justify-center rounded-xl border-2 bg-white shadow-sm transition dark:bg-gray-900
            ${dragging ? "scale-105 shadow-lg" : "group-hover:-translate-y-0.5 group-hover:shadow-md"}
            ${highlight ? "border-brand-500 text-brand-600 dark:text-brand-400" : tinted ? "text-slate-600 dark:text-gray-300" : "border-slate-200 text-slate-600 dark:border-gray-700 dark:text-gray-300"}
            ${host.status === "offline" && !signals?.blink ? "opacity-60" : ""} ${signals?.blink ? "host-blink" : ""}`}
          style={tinted && !highlight ? { borderColor: paint.color, borderWidth: 3 } : undefined}
        >
          <Icon size={24} />
          <span className={`absolute -right-1 -top-1 h-3 w-3 rounded-full ring-2 ring-white dark:ring-gray-900 ${s.dot}`} />
          {marked && (
            <span className="absolute -bottom-1.5 -left-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-white ring-2 ring-white dark:ring-gray-900">
              <Check size={10} strokeWidth={3} />
            </span>
          )}
        </span>
      </span>
      {tinted && paint.value
        ? <span className="rounded-full px-1.5 text-[10.5px] font-semibold text-white" style={{ backgroundColor: paint.color }}>{paint.value}</span>
        : <AccessoryIcons items={host.accessories} />}
    </button>
  );
});

function ToolButton({ label, onClick, children, pressed }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={pressed}
      className={`flex h-8 w-8 items-center justify-center transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/10 dark:hover:text-white ${pressed ? "text-brand-600 dark:text-brand-400" : "text-slate-600 dark:text-gray-300"}`}>
      {children}
    </button>
  );
}

// Os pontos só mudam com o mapa, não com o arrasto: só o retângulo da tela anda
const MiniDots = memo(function MiniDots({ items, t }) {
  return (
    <>
      {items.circles.map((c) => (
        <circle key={c.key} cx={c.cx * t.s + t.ox} cy={c.cy * t.s + t.oy} r={Math.max(2, c.r * t.s)} fill={c.color} fillOpacity={0.18} stroke={c.color} strokeOpacity={0.5} />
      ))}
      {items.dots.map((d) => <circle key={d.key} cx={d.x * t.s + t.ox} cy={d.y * t.s + t.oy} r={d.r} fill={d.color} />)}
    </>
  );
});

function Minimap({ box, items, view, size, onCenter }) {
  const t = useMemo(() => miniTransform(box, MINI.w, MINI.h), [box]);
  const r = visibleRect(view, size);
  const dragging = useRef(false);
  const go = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onCenter(miniToWorld(t, e.clientX - rect.left, e.clientY - rect.top));
  };
  return (
    <Overlay className="bottom-14 right-3 z-20 overflow-hidden rounded-lg bg-white/90 shadow-md ring-1 ring-slate-200 dark:bg-gray-900/90 dark:ring-gray-700">
      <svg
        width={MINI.w} height={MINI.h} role="img" aria-label="Minimapa: clique ou arraste para ir a outra parte do mapa"
        className="block cursor-crosshair touch-none"
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); go(e); }}
        onPointerMove={(e) => { if (dragging.current) go(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <MiniDots items={items} t={t} />
        <rect
          x={r.x * t.s + t.ox} y={r.y * t.s + t.oy} width={Math.max(4, r.w * t.s)} height={Math.max(4, r.h * t.s)}
          fill="rgb(59 130 246 / 0.08)" stroke="rgb(59 130 246)" strokeWidth={1.5} rx={2}
        />
      </svg>
    </Overlay>
  );
}

function Legend({ colorBy, counts, tv }) {
  const mode = COLOR_MODES.find((m) => m.key === colorBy) ?? COLOR_MODES[0];
  return (
    <div className={`pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-15rem)] space-y-1 rounded-md bg-white/85 px-2 py-1.5 text-slate-500 dark:bg-gray-900/85 dark:text-gray-400 ${tv ? "text-[13px]" : "text-[11px]"}`}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-slate-700 dark:text-gray-200">{mode.label}:</span>
        {mode.key === "group" ? <span>cor de cada grupo</span> : mode.legend.map(([tone, label]) => (
          <span key={tone} className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: TONE[tone] }} /> {label}
            {counts[tone] != null && <span className="tabular-nums text-slate-400">· {counts[tone]}</span>}
          </span>
        ))}
      </p>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1"><MaintenanceBadge size={14} /> Em manutenção (OS aberta)</span>
        <span className="inline-flex items-center gap-1"><SecurityBadge size={16} /> Aviso de segurança (Zabbix)</span>
      </p>
      {!tv && <p className="hidden xl:block">Arraste o fundo para mover · roda do mouse para zoom · Shift + clique seleciona vários · arraste a bolha de um grupo para levá-lo inteiro</p>}
    </div>
  );
}

// Tudo que fica dentro do zoom. Não depende de view.x/y: arrastar o fundo só move o transform
// de fora e não redesenha nada aqui
const World = memo(function World({
  hub, center, nets, clusters, visible, positions, signals, paints, matchIds, selected, markedSet, colorBy, k, level, bubbleScale, drag,
  hubOf, netPos, begin, act, guard, hostDown, hostClick,
}) {
  const [hoverId, setHoverId] = useState(null);
  const originOf = (networkId) => netPos.get(networkId) ?? center;
  const dragGroup = (e, c, onTap) => begin(e, "nodes", [c.key, ...c.members], onTap, { [c.key]: c.hub });
  const selectedHostId = selected?.type === "host" ? selected.id : null;
  const draggingIds = new Set(drag?.kind === "nodes" ? drag.ids : []);
  const flow = !drag && level !== "dot" && visible.length <= FLOW_MAX;

  return (
    <>
      <svg
        width={SVG_HALF * 2} height={SVG_HALF * 2} viewBox={`${-SVG_HALF} ${-SVG_HALF} ${SVG_HALF * 2} ${SVG_HALF * 2}`}
        className="absolute overflow-visible" style={{ left: -SVG_HALF, top: -SVG_HALF, pointerEvents: "none" }} aria-hidden="true"
      >
        {nets.map((n) => (
          <line key={n.key} x1={center.x} y1={center.y} x2={n.pos.x} y2={n.pos.y} stroke={n.net.color} strokeOpacity={0.7}
            strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
        {clusters.map((c) => (
          <g key={c.group.id} opacity={c.dim ? 0.3 : 1}>
            <circle cx={c.cx} cy={c.cy} r={c.r} fill={c.group.color} fillOpacity={selected?.type === "group" && selected.id === (c.group.baseId ?? c.group.id) ? 0.12 : c.folded ? 0.1 : 0.05}
              stroke={c.group.color} strokeOpacity={c.folded ? 0.6 : 0.35} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeDasharray={c.folded ? "none" : "8 8"} />
            {/* Faixa invisível na borda: também arrasta o grupo inteiro */}
            <circle cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke="transparent" strokeWidth={18 / k}
              style={{ pointerEvents: "stroke", cursor: drag ? "grabbing" : "move" }}
              onPointerDown={(e) => dragGroup(e, c, () => act("onSelectGroup", c.group.id))} />
            <line x1={c.origin.x} y1={c.origin.y} x2={c.hub.x} y2={c.hub.y} stroke={c.group.color} strokeOpacity={0.55}
              strokeWidth={2.5} strokeLinecap="round" strokeDasharray="10 8" vectorEffect="non-scaling-stroke" className={drag ? "" : "host-link-flow"} />
          </g>
        ))}
        {visible.map((h) => {
          const p = positions[h.id];
          const active = h.id === selectedHostId || h.id === hoverId || markedSet.has(h.id);
          const offline = h.status === "offline";
          const from = hubOf.get(h.id)?.hub ?? originOf(h.networkId);
          return (
            <line key={h.id} x1={from.x} y1={from.y} x2={p.x} y2={p.y}
              stroke={active ? undefined : STATUS[h.status].line}
              strokeWidth={active ? 2.5 : level === "dot" ? 1 : 1.5}
              vectorEffect="non-scaling-stroke"
              strokeOpacity={matchIds && !matchIds.has(h.id) ? 0.15 : offline ? 0.45 : active ? 1 : 0.7}
              strokeDasharray={offline ? "3 5" : "6 6"}
              className={`${active ? "stroke-brand-500" : ""} ${offline || drag || !(flow || active) ? "" : "host-link-flow"}`} />
          );
        })}
      </svg>

      {clusters.map((c) => {
        const sw = isSwitchGroup(c.group);
        const on = sw ? selected?.type === "switch" && selected.id === c.group.switchId : selected?.type === "group" && selected.id === (c.group.baseId ?? c.group.id);
        const sm = c.summary;
        return (
          <div key={c.group.id} className="absolute z-10" style={{ left: c.hub.x, top: c.hub.y, transform: `translate(-50%, -50%) scale(${bubbleScale})` }}>
            <button
              type="button"
              onPointerDown={(e) => dragGroup(e, c)}
              onClick={guard(() => act("onSelectGroup", c.group.id))}
              style={{ backgroundColor: c.group.color }}
              className={`flex h-24 w-24 flex-col items-center justify-center border-4 text-white shadow-lg outline-none transition focus-visible:ring-4 focus-visible:ring-brand-300 ${sw ? "rounded-2xl" : "rounded-full"}
                ${on ? "border-white ring-4 ring-brand-400/60" : c.matches ? "border-white ring-4 ring-amber-300/80" : "border-white/70 dark:border-gray-900/70"} ${draggingIds.has(c.key) ? "scale-105 cursor-grabbing" : "cursor-move"} ${c.dim ? "opacity-40" : ""}`}
              aria-label={`${sw ? "Switch" : "Grupo"} ${c.group.name}: ${sm.total} computadores, ${sm.offline} offline${c.folded ? ", recolhido" : ""}`}
              title={sw ? "Clique para ver o switch e as portas · arraste para levar tudo junto" : "Clique para ver o grupo · arraste para levar o grupo inteiro"}
            >
              {sw && <Router size={16} className="mb-0.5" />}
              <span className="max-w-[80px] truncate px-1 text-[13px] font-bold leading-tight">{c.group.name}</span>
              <span className="mt-0.5 rounded-full bg-white/25 px-2 text-[11px] font-semibold tabular-nums">{sm.total}</span>
              {sm.offline > 0 && <span className="mt-0.5 text-[9.5px] text-white/85">{sm.offline} offline</span>}
            </button>
            {c.blinking > 0 && (
              <span className="host-blink-dot pointer-events-none absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white ring-2 ring-white dark:ring-gray-900"
                title={`${c.blinking} computador${c.blinking > 1 ? "es" : ""} com problema novo`}>
                {c.blinking}
              </span>
            )}
            {/* Recolhido: o que está dentro aparece como selos em volta da bolha */}
            {c.folded && (sm.maintenance > 0 || sm.security > 0 || c.matches) ? (
              <span className="pointer-events-none absolute -top-2 left-1/2 flex -translate-x-1/2 items-center gap-1">
                {sm.maintenance > 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-1 text-[10px] font-semibold text-red-700 shadow"><MaintenanceBadge size={12} />{sm.maintenance}</span>}
                {sm.security > 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-1 text-[10px] font-semibold text-amber-700 shadow"><SecurityBadge size={13} />{sm.security}</span>}
                {c.matches > 0 && <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-bold text-amber-900 shadow" title="Resultados da busca dentro do grupo">{c.matches}</span>}
              </span>
            ) : null}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => act("onToggleCollapse", c.group.id)}
              aria-label={c.folded ? `Expandir o grupo ${c.group.name}` : `Recolher o grupo ${c.group.name}`}
              title={c.folded ? "Expandir: mostrar os computadores" : "Recolher: mostrar só a bolha com os totais"}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-700 shadow-md ring-1 ring-slate-200 transition hover:bg-slate-50 dark:bg-gray-800 dark:text-gray-200 dark:ring-gray-700"
            >
              {c.folded ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
            </button>
          </div>
        );
      })}

      {nets.map((n) => {
        const sw = n.net.kind === "switch";
        const on = sw ? selected?.type === "switch" && selected.id === n.net.switchId : selected?.type === "network" && selected.id === n.net.id;
        return (
          <button
            key={n.key}
            type="button"
            onPointerDown={(e) => begin(e, "nodes", [n.key], undefined, { [n.key]: n.pos })}
            onClick={guard(() => act("onSelectNetwork", n.net.id))}
            style={{ left: n.pos.x, top: n.pos.y, backgroundColor: n.net.color, transform: `translate(-50%, -50%) scale(${bubbleScale})` }}
            className={`absolute z-10 flex h-28 w-28 flex-col items-center justify-center gap-0.5 ${sw ? "rounded-3xl" : "rounded-full"} border-4 text-white shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-brand-300
              ${on ? "border-white ring-4 ring-brand-400/60" : "border-white/70 dark:border-gray-900/70"} ${draggingIds.has(n.key) ? "cursor-grabbing" : "cursor-move"}`}
            aria-label={sw ? `Switch ${n.net.name}: ${n.count} computadores` : `Rede ${n.net.name}: ${n.net.cidrs.join(", ")}, ${n.count} computadores`}
            title={sw ? "Clique para ver o switch e as portas · arraste para mover" : `${n.net.cidrs.join(", ")}${n.net.switchHost ? ` · switch ${n.net.switchHost}` : ""}`}
          >
            {sw ? <Router size={20} /> : <Network size={20} />}
            <span className="max-w-[92px] truncate px-1 text-[13px] font-bold leading-tight">{n.net.name}</span>
            {sw
              ? <span className="text-[9.5px] text-white/85">switch</span>
              : <span className="font-mono text-[9.5px] text-white/85">{n.net.cidrs[0]}{n.net.cidrs.length > 1 ? ` +${n.net.cidrs.length - 1}` : ""}</span>}
            <span className="rounded-full bg-white/25 px-2 text-[10.5px] font-semibold tabular-nums">{n.count}</span>
          </button>
        );
      })}

      <button
        type="button"
        onPointerDown={(e) => begin(e, "nodes", ["center"])}
        onClick={guard(() => act("onSelectCenter"))}
        aria-label={`${hub.name}, centro da rede`}
        style={{ left: center.x, top: center.y, transform: `translate(-50%, -50%) scale(${bubbleScale})` }}
        className={`absolute flex h-36 w-36 flex-col items-center justify-center gap-1 rounded-full border-4 border-brand-100 bg-brand-600 text-white shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-brand-300 dark:border-brand-900/60 ${draggingIds.has("center") ? "cursor-grabbing" : "cursor-pointer"}`}
      >
        <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-brand-400/20 motion-reduce:animate-none" />
        <Building2 size={30} />
        <span className="text-base font-bold tracking-wide">{hub.name}</span>
        <span className="font-mono text-[10.5px] text-white/80">{hub.network ?? ""}</span>
      </button>

      {visible.map((h) => {
        const common = {
          host: h,
          signals: signals[h.id],
          pos: positions[h.id],
          paint: paints.get(h.id),
          selected: h.id === selectedHostId,
          marked: markedSet.has(h.id),
          dimmed: !!matchIds && !matchIds.has(h.id),
          dragging: draggingIds.has(h.id),
          onDown: hostDown,
          onTap: hostClick,
          onHover: setHoverId,
        };
        return level === "full" ? <HostCard key={h.id} {...common} colorBy={colorBy} /> : <HostDot key={h.id} {...common} k={k} level={level} />;
      })}
    </>
  );
});

export default function NetworkMap({
  hub, hosts, networks = [], signals = {}, groups, colorGroups = groups, positions, view, size, matchIds = null, selected, marked = [], className = "",
  colorBy = "status", collapsed = [], minimap = true, tv = false, showLegend = true, children,
  onPositions, onView, onResize, onSelectHost, onSelectGroup, onSelectCenter, onSelectNetwork, onClear, onFit, onToggleCollapse, onToggleMinimap,
}) {
  const viewportRef = useRef(null);
  const viewRef = useRef(view);
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const markedRef = useRef(marked);
  markedRef.current = marked;
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState(null);

  // Quem chama passa funções novas a cada render: o mapa lê sempre as atuais por aqui, para os
  // handlers dele não mudarem e o memo da camada do mundo valer
  const handlers = useRef(null);
  handlers.current = { onSelectHost, onSelectGroup, onSelectCenter, onSelectNetwork, onClear, onToggleCollapse, onView, onPositions };
  const act = useCallback((name, ...args) => handlers.current[name]?.(...args), []);

  // Arrasto e roda do mouse disparam bem mais eventos que quadros: junta tudo e aplica uma vez por quadro
  const frame = useRef({ id: 0, view: null, positions: null });
  const flush = useCallback(() => {
    const f = frame.current;
    if (f.id) cancelAnimationFrame(f.id);
    f.id = 0;
    if (f.view) { const v = f.view; f.view = null; handlers.current.onView(v); }
    if (f.positions) { const p = f.positions; f.positions = null; handlers.current.onPositions((prev) => ({ ...prev, ...p })); }
  }, []);
  const schedule = useCallback(() => { if (!frame.current.id) frame.current.id = requestAnimationFrame(flush); }, [flush]);
  const pushView = useCallback((v) => { frame.current.view = v; viewRef.current = v; schedule(); }, [schedule]);
  const pushPositions = useCallback((next) => { frame.current.positions = { ...frame.current.positions, ...next }; schedule(); }, [schedule]);
  // Com um zoom ainda na fila, a próxima roda continua dele, não do view antigo
  if (!frame.current.view) viewRef.current = view;
  useEffect(() => () => cancelAnimationFrame(frame.current.id), []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      onResize({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onResize]);

  // A roda do mouse precisa de listener não passivo, senão a página rola junto com o zoom.
  // Dentro de um popup ela rola o popup.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (e.target.closest?.("[data-overlay]")) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      pushView(zoomAt(viewRef.current, e.clientX - rect.left, e.clientY - rect.top, factor));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pushView]);

  // kind: "pan" (fundo), "nodes" (um host, a ORGAO, a seleção ou um grupo com a bolha).
  // seed = posição de partida de quem ainda não tem uma salva (a bolha calculada no meio do grupo)
  const begin = useCallback((e, kind, ids = [], onTap, seed = {}) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const v = viewRef.current;
    const start = { ...seed, ...positionsRef.current };
    let moved = false;

    const move = (ev) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        moved = true;
        setDrag({ kind, ids });
      }
      if (kind === "pan") {
        pushView({ ...v, x: v.x + dx, y: v.y + dy });
      } else {
        const next = {};
        for (const id of ids) if (start[id]) next[id] = { x: Math.round(start[id].x + dx / v.k), y: Math.round(start[id].y + dy / v.k) };
        pushPositions(next);
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      flush();
      setDrag(null);
      if (moved) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
      } else {
        onTap?.();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }, [pushView, pushPositions, flush]);

  const guard = useCallback((fn) => (e) => { if (!suppressClick.current) fn(e); }, []);
  // Arrastar um computador selecionado leva a seleção inteira junto
  const hostDown = useCallback((e, id) => {
    const m = markedRef.current;
    begin(e, "nodes", m.includes(id) && !e.shiftKey ? m : [id]);
  }, [begin]);
  const hostClick = useCallback((e, id) => { if (!suppressClick.current) act("onSelectHost", id, e.shiftKey); }, [act]);

  const k = view.k;
  const level = detailLevel(k);
  // Bolhas (ORGAO, redes, grupos) não encolhem abaixo de um tamanho legível na tela
  const bubbleScale = Math.max(1, 0.7 / k);
  const center = positions.center;
  const markedSet = useMemo(() => new Set(marked), [marked]);
  const hostById = useMemo(() => new Map(hosts.map((h) => [h.id, h])), [hosts]);
  // Cor "Grupo" = grupo de setor, mesmo com o computador desenhado dentro da bolha do switch
  const groupByHost = useMemo(() => new Map(colorGroups.flatMap((g) => g.hostIds.map((id) => [id, g]))), [colorGroups]);
  const hidden = useMemo(() => hiddenHosts(groups, collapsed), [groups, collapsed]);
  const paints = useMemo(
    () => new Map(hosts.map((h) => [h.id, colorOf(h, colorBy, { signals: signals[h.id], group: groupByHost.get(h.id) })])),
    [hosts, colorBy, signals, groupByHost],
  );
  const counts = useMemo(() => {
    const out = {};
    for (const p of paints.values()) if (p.tone) out[p.tone] = (out[p.tone] ?? 0) + 1;
    return out;
  }, [paints]);

  // Redes: cada uma é uma bolha ligada à ORGAO; os grupos e computadores dela ligam nela
  const nets = useMemo(() => {
    const perNet = new Map();
    for (const h of hosts) if (h.networkId != null) perNet.set(h.networkId, (perNet.get(h.networkId) ?? 0) + 1);
    return networks.map((n, i) => {
      const own = positions[netKey(n.id)];
      const pos = own ?? { x: center.x + 700 * Math.cos((i / networks.length) * 2 * Math.PI), y: center.y + 700 * Math.sin((i / networks.length) * 2 * Math.PI) };
      return { net: n, key: netKey(n.id), pos, count: perNet.get(n.id) ?? 0 };
    });
  }, [networks, positions, center, hosts]);
  const netPos = useMemo(() => new Map(nets.map((n) => [n.net.id, n.pos])), [nets]);

  // Cada grupo: a bolha (hub) ligada à ORGAO (ou à rede dele) e os computadores ligados à bolha.
  // Recolhido, o círculo fica só em volta da bolha e os computadores não aparecem.
  const clusters = useMemo(() => {
    const folded = new Set(collapsed);
    return groups
      .map((g) => {
        const members = g.hostIds.filter((id) => positions[id]);
        const hubPos = members.length ? groupHub(g, positions) : null;
        if (!hubPos) return null;
        const isFolded = folded.has(g.id);
        const c = isFolded ? { cx: hubPos.x, cy: hubPos.y, r: 70 * bubbleScale } : groupCircle([...members.map((id) => positions[id]), hubPos]);
        const matches = matchIds ? members.filter((id) => matchIds.has(id)).length : null;
        return {
          ...c, group: g, members, hub: hubPos, key: hubKey(g.id), folded: isFolded, matches, dim: matches === 0,
          origin: netPos.get(groupNetworkId(g, hostById)) ?? center,
          summary: groupSummary(g, hostById, signals), blinking: members.filter((id) => signals[id]?.blink).length,
        };
      })
      .filter(Boolean);
  }, [groups, positions, collapsed, bubbleScale, matchIds, netPos, hostById, center, signals]);
  const hubOf = useMemo(() => new Map(clusters.flatMap((c) => c.members.map((id) => [id, c]))), [clusters]);
  const ready = size.width > 0;
  const visible = useMemo(() => hosts.filter((h) => positions[h.id] && !hidden.has(h.id)), [hosts, positions, hidden]);

  const showMini = minimap && !tv;
  const miniItems = useMemo(() => (showMini ? {
    circles: clusters.map((c) => ({ key: c.key, cx: c.cx, cy: c.cy, r: c.r, color: c.group.color })),
    dots: [
      ...visible.map((h) => ({ key: h.id, x: positions[h.id].x, y: positions[h.id].y, r: 1.8, color: paints.get(h.id).color })),
      { key: "center", x: center.x, y: center.y, r: 4, color: "#2563eb" },
    ],
  } : null), [showMini, clusters, visible, positions, paints, center]);
  const worldBox = useMemo(
    () => (showMini ? bounds(Object.fromEntries([["center", center], ...visible.map((h) => [h.id, positions[h.id]])]), clusters) : null),
    [showMini, center, visible, positions, clusters],
  );
  const centerMini = useCallback((p) => pushView(centerOn(p, viewRef.current, size.width, size.height)), [pushView, size]);

  return (
    <div
      ref={viewportRef}
      onPointerDown={(e) => begin(e, "pan", [], onClear)}
      // overflow-hidden ainda deixa o navegador rolar a área (foco num computador fora da tela,
      // arrastar selecionando texto): rolada, as barras e o popup saem do lugar. O mapa só anda pelo pan.
      onScroll={(e) => { const el = e.currentTarget; if (el.scrollLeft || el.scrollTop) { el.scrollLeft = 0; el.scrollTop = 0; } }}
      className={`hosts-grid relative touch-none select-none overflow-hidden ${drag?.kind === "pan" ? "cursor-grabbing" : "cursor-grab"} ${className}`}
      style={{ backgroundSize: `${24 * k}px ${24 * k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
    >
      {ready && (
        <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${k})`, transformOrigin: "0 0" }}>
          <World
            hub={hub} center={center} nets={nets} clusters={clusters} visible={visible} positions={positions} signals={signals} paints={paints}
            matchIds={matchIds} selected={selected} markedSet={markedSet} colorBy={colorBy} k={k} level={level} bubbleScale={bubbleScale} drag={drag}
            hubOf={hubOf} netPos={netPos} begin={begin} act={act} guard={guard} hostDown={hostDown} hostClick={hostClick}
          />
        </div>
      )}

      {ready && miniItems && <Minimap box={worldBox} items={miniItems} view={view} size={size} onCenter={centerMini} />}

      {!tv && (
        <Overlay className="bottom-3 right-3 flex items-center divide-x divide-slate-200 overflow-hidden rounded-lg bg-white/95 shadow-md ring-1 ring-slate-200 dark:divide-gray-700 dark:bg-gray-900/95 dark:ring-gray-700">
          <ToolButton label="Diminuir zoom" onClick={() => onView(zoomAt(view, size.width / 2, size.height / 2, 1 / 1.25))}><Minus size={15} /></ToolButton>
          <span className="w-12 text-center text-xs tabular-nums text-slate-500 dark:text-gray-400">{Math.round(k * 100)}%</span>
          <ToolButton label="Aumentar zoom" onClick={() => onView(zoomAt(view, size.width / 2, size.height / 2, 1.25))}><Plus size={15} /></ToolButton>
          <ToolButton label="Enquadrar tudo" onClick={onFit}><Maximize size={14} /></ToolButton>
          <ToolButton label={minimap ? "Esconder o minimapa" : "Mostrar o minimapa"} pressed={minimap} onClick={onToggleMinimap}><MapIcon size={14} /></ToolButton>
        </Overlay>
      )}
      {showLegend && <Legend colorBy={colorBy} counts={counts} tv={tv} />}
      {ready && children}
    </div>
  );
}
