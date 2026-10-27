import { describe, it, expect } from "vitest";
import { WORK_PAUSE_REASONS } from "../../../../backend/src/utils/osWork.js";
import { PAUSE_REASONS, formatClock, formatDuration, sessionMs, summarizeWork } from "./workTime";

const H = 3600000;
const at = (h) => new Date(Date.UTC(2026, 9, 26, 8) + h * H).toISOString();
const ana = { id: 1, name: "Ana" };
const bia = { id: 2, name: "Bia" };

describe("tempo de trabalho da OS", () => {
  it("acumula as sessões de cada técnico, inclusive em dias diferentes", () => {
    const sessions = [
      { user: ana, startedAt: at(0), endedAt: at(2) },
      { user: bia, startedAt: at(2), endedAt: at(3) },
      { user: ana, startedAt: at(24), endedAt: at(25.5) },
    ];
    const s = summarizeWork(sessions, Date.parse(at(30)));
    expect(s.byTech.map((t) => [t.user.name, t.ms / H, t.count])).toEqual([["Ana", 3.5, 2], ["Bia", 1, 1]]);
    expect(s.totalMs).toBe(4.5 * H);
    expect(s.active).toBeNull();
  });

  it("a sessão aberta conta até agora e marca quem está trabalhando", () => {
    const sessions = [
      { user: ana, startedAt: at(0), endedAt: at(1) },
      { user: bia, startedAt: at(1), endedAt: null },
    ];
    const s = summarizeWork(sessions, Date.parse(at(4)));
    expect(s.active.user).toEqual(bia);
    expect(s.byTech[0]).toMatchObject({ user: bia, ms: 3 * H, active: true });
    expect(s.byTech[1]).toMatchObject({ user: ana, active: false });
  });

  it("relógio adiantado em relação ao início não gera tempo negativo", () => {
    expect(sessionMs({ startedAt: at(2), endedAt: null }, Date.parse(at(1)))).toBe(0);
  });

  it("sem sessões: nada a mostrar", () => {
    expect(summarizeWork([], 0)).toEqual({ active: null, byTech: [], totalMs: 0 });
  });

  it("formata a duração", () => {
    expect(formatDuration(45000)).toBe("menos de 1 min");
    expect(formatDuration(5 * 60000)).toBe("5 min");
    expect(formatDuration(2 * H + 5 * 60000)).toBe("2h 05min");
    expect(formatDuration(27 * H)).toBe("27h 00min");
  });

  it("relógio com segundos", () => {
    expect(formatClock(45000)).toBe("00:00:45");
    expect(formatClock(2 * H + 5 * 60000 + 9000)).toBe("02:05:09");
    expect(formatClock(123 * H)).toBe("123:00:00");
    expect(formatClock(-5)).toBe("00:00:00");
  });

  it("motivos de pausa iguais aos do servidor", () => {
    expect(Object.fromEntries(PAUSE_REASONS.map((r) => [r.code, r.label]))).toEqual(WORK_PAUSE_REASONS);
  });
});
