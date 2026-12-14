import { describe, expect, it } from "vitest";
import { summarizeBackups } from "../src/utils/backups.js";

const now = new Date("2026-12-15T00:30:00-04:00");
function run(finishedAt, changes = {}) {
  return {
    target: "hub-gti", label: "Hub", status: "SUCCESS",
    startedAt: new Date(Date.parse(finishedAt) - 60000), finishedAt: new Date(finishedAt),
    sizeBytes: 5000000000n, durationSec: 60, fileName: "hub.sql", message: null, host: "srv", forced: false,
    ...changes,
  };
}

describe("Resumo dos backups", () => {
  it("mantém a ordem e os nomes previstos e indica quem nunca enviou backup", () => {
    const targets = summarizeBackups([], now);
    expect(targets.map(({ target, label }) => [target, label])).toEqual([
      ["hub-gti", "HUB GTi"], ["orgao-rh", "ORGAO RH"], ["pitrig", "PITRIG"],
    ]);
    expect(targets[0]).toMatchObject({ state: "never", lastRun: null, lastSuccess: null });
    expect(targets[0].days).toHaveLength(30);
    expect(targets[0].days[0]).toEqual({ date: "2026-11-16", status: null, sizeBytes: null });
    expect(targets[0].days.at(-1).date).toBe("2026-12-15");
  });

  it("usa a última execução do dia em Manaus e preserva o sucesso anterior à falha", () => {
    const failure = run("2026-12-14T23:30:00-04:00", { status: "FAILED", sizeBytes: null });
    const success = run("2026-12-14T18:00:00-04:00", { forced: true });
    const [hub] = summarizeBackups(Object.freeze([failure, success]), now, { days: 2 });
    expect(hub.state).toBe("failed");
    expect(hub.lastRun.status).toBe("FAILED");
    expect(hub.lastRun.forced).toBe(false);
    expect(hub.lastSuccess.forced).toBe(true);
    expect(hub.lastSuccess.sizeBytes).toBe(5000000000);
    expect(hub.days).toEqual([
      { date: "2026-12-14", status: "FAILED", sizeBytes: null, forced: false },
      { date: "2026-12-15", status: null, sizeBytes: null },
    ]);
  });

  it("só atrasa depois de 26 horas e prioriza a falha mesmo antiga", () => {
    const targets = summarizeBackups([
      run("2026-12-13T22:30:00-04:00"),
      run("2026-12-13T22:29:59-04:00", { target: "orgao-rh" }),
      run("2026-11-01T18:00:00-04:00", { target: "pitrig", status: "FAILED" }),
    ], now);
    expect(targets.map(t => t.state)).toEqual(["ok", "late", "failed"]);
    expect(targets[0].label).toBe("HUB GTi");
    expect(targets[2].lastSuccess).toBeNull();
  });

  it("desempata pelo maior id quando dois horários ISO representam o mesmo instante", () => {
    const instant = "2026-12-15T00:00:00-04:00";
    const [hub] = summarizeBackups([
      run(instant, { id: 1, finishedAt: instant }),
      run(instant, { id: 2, finishedAt: "2026-12-15T04:00:00Z", status: "FAILED", sizeBytes: null, forced: true }),
    ], now);
    expect(hub.state).toBe("failed");
    expect(hub.lastRun.forced).toBe(true);
    expect(hub.days.at(-1)).toEqual({ date: "2026-12-15", status: "FAILED", sizeBytes: null, forced: true });
    expect(hub.lastSuccess.sizeBytes).toBe(5000000000);
  });

  it("acrescenta o destino extra com o nome mais recente e converte BigInt em número", () => {
    const targets = summarizeBackups([
      run("2026-12-15T04:00:00Z", { target: "extra", label: "Novo" }),
      run("2026-12-14T04:00:00Z", { target: "extra", label: "Antigo" }),
    ], now);
    expect(targets).toHaveLength(4);
    expect(targets[3]).toMatchObject({ target: "extra", label: "Novo", lastRun: { sizeBytes: 5000000000 } });
    expect(targets[3].days.at(-1)).toEqual({ date: "2026-12-15", status: "SUCCESS", sizeBytes: 5000000000, forced: false });
  });
});
