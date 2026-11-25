import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deadlineLabel, matchesSla, slaBadge, slaSummary } from "./slaText";
import { DEFAULT_SLA_POLICY, compileCalendar, slaSortKey, slaView } from "./slaCore";

// Quebras de linha não contam: o git no Windows troca LF por CRLF
const read = (p) => readFileSync(resolve(__dirname, p), "utf8").replace(/\r\n/g, "\n");

describe("SLA no front", () => {
  it("slaCore.js é idêntico ao do servidor", () => {
    expect(read("./slaCore.js")).toBe(read("../../../../backend/src/utils/slaCore.js"));
  });

  const cal = compileCalendar({ mode: "24X7" });
  const now = Date.parse("2026-11-23T14:00:00Z");
  const H = 3600000;
  const make = (hoursLeft, extra = {}) => ({
    status: "IN_SERVICE",
    sla: { startAt: new Date(now + (hoursLeft - 4) * H), respondedAt: new Date(now - H), responseMinutes: null, resolveMinutes: 240, deadline: new Date(now + hoursLeft * H), ...extra },
  });
  const view = (t) => slaView(t, now, cal, 75);

  it("filtros e ordem: estourados primeiro, depois quem vence antes, pausados e encerrados no fim", () => {
    const list = [make(3), make(-1), make(0.5), make(-2), { ...make(1), status: "PAUSADO", pausedAt: new Date(now) }, { ...make(1), status: "COMPLETED", completedAt: new Date(now) }];
    const order = list.map((t, i) => [i, slaSortKey(view(t))]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
    expect(order).toEqual([3, 1, 2, 0, 4, 5]);
    expect(list.map((t) => matchesSla(view(t), "late"))).toEqual([false, true, false, true, false, false]);
    expect(list.map((t) => matchesSla(view(t), "warn"))).toEqual([false, false, true, false, false, false]);
    expect(matchesSla(null, "none")).toBe(true);
    expect(matchesSla(view(list[0]), "none")).toBe(false);
    expect(matchesSla(view(list[0]), "")).toBe(true);
  });

  it("enquanto ninguém assume, o selo fala do 1º atendimento; depois da solução estourada, dela", () => {
    const waiting = make(3, { respondedAt: null, responseMinutes: 30, responseDeadline: new Date(now - 10 * 60000) });
    expect(slaBadge(view(waiting), now).label).toBe("1º atend. atrasado 10 min");
    const both = make(-1, { respondedAt: null, responseMinutes: 30, responseDeadline: new Date(now - 3 * H) });
    expect(slaBadge(view(both), now).label).toBe("Atrasado 1h");
    expect(slaBadge(view(make(0.5)), now)).toMatchObject({ tone: "warn", label: "Vence em 30 min" });
    expect(slaBadge(null, now)).toBeNull();
  });

  it("prazo em texto relativo ao dia de Manaus", () => {
    expect(deadlineLabel("2026-11-23T20:30:00Z", now)).toBe("hoje 16:30");
    expect(deadlineLabel("2026-11-24T14:00:00Z", now)).toBe("amanhã 10:00");
    expect(deadlineLabel("2026-12-24T14:00:00Z", now)).toBe("24/12 10:00");
  });

  it("resumo do SLA de categorias e subcategorias", () => {
    const sum = (x) => slaSummary(DEFAULT_SLA_POLICY, { category: {}, priority: "MEDIUM", ...x });
    expect(sum({ perSub: true })).toBe("Pela prioridade de cada subcategoria");
    expect(sum({ category: { slaHours: 8 }, perSub: true })).toBe("assumir pela prioridade de cada subcategoria, 8h para resolver (da categoria)");
    expect(sum({ category: { slaHours: 8, slaResponseMinutes: 30 }, perSub: true })).toBe("30 min para assumir, 8h para resolver — da categoria");
    expect(sum({ subcategory: {} })).toBe("4h para assumir, 27h para resolver — pela prioridade");
    expect(sum({ subcategory: { slaHours: 2 } })).toBe("4h para assumir (pela prioridade), 2h para resolver (próprio desta subcategoria)");
    expect(sum({ subcategory: { slaExempt: true } })).toBe("Sem SLA");
    expect(sum({ category: { slaExempt: true }, subcategory: {} })).toBe("Sem SLA (definido na categoria)");
  });

  it("política padrão: expediente de segunda a sexta", () => {
    expect(compileCalendar(DEFAULT_SLA_POLICY.calendar).week.map((w) => w.length)).toEqual([0, 1, 1, 1, 1, 1, 0]);
  });
});
