import { describe, expect, it } from "vitest";
import {
  agentLabel, axisTick, formatBps, formatBytes, formatUptime, historyRows, meterLevel, sortContainers, uptimeCoverage,
} from "./serverView";

describe("Indicadores do servidor", () => {
  it("distingue a ausência de resposta do estado desconhecido do agente", () => {
    expect(agentLabel(true)).toBe("Agente respondendo");
    expect(agentLabel(false)).toBe("Agente sem resposta");
    expect(agentLabel(null)).toBe("Agente sem dados");
  });

  it("usa bytes binários e taxas em bits com prefixos decimais", () => {
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBps(0)).toBe("0 b/s");
    expect(formatBps(1500)).toBe("1,5 Kb/s");
    expect(formatBps(2_000_000)).toBe("2 Mb/s");
    expect(formatBps(1_000_000_000)).toBe("1 Gb/s");
  });

  it.each([null, NaN, -1, Infinity])("mostra traço para medidas inválidas (%s)", (value) => {
    expect(formatBytes(value)).toBe("—");
    expect(formatBps(value)).toBe("—");
    expect(formatUptime(value)).toBe("—");
  });

  it("mostra o tempo ligado em dias, horas e minutos", () => {
    expect(formatUptime(0)).toBe("0 s");
    expect(formatUptime(120)).toBe("2 min");
    expect(formatUptime(3720)).toBe("1 h 2 min");
    expect(formatUptime(86400)).toBe("1 dia");
    expect(formatUptime(12 * 86400 + 3600)).toBe("12 dias 1 h");
  });

  it("limita a barra de tempo ligado ao período selecionado", () => {
    expect(uptimeCoverage(43200, "24h")).toBe(50);
    expect(uptimeCoverage(7 * 43200, "7d")).toBe(50);
    expect(uptimeCoverage(8 * 86400, "7d")).toBe(100);
    expect(uptimeCoverage(null, "7d")).toBeNull();
  });

  it.each([[0, "ok"], [79.99, "ok"], [80, "warn"], [89.9, "warn"], [90, "crit"], [100, "crit"]])(
    "classifica %s%% como %s", (pct, level) => expect(meterLevel(pct)).toBe(level),
  );

  it("ordena os contêineres parados primeiro e depois por nome sem alterar a lista", () => {
    const list = ["beta", "api", "web", "cache"].map((name, i) => ({ name, running: i < 2 }));
    expect(sortContainers(list).map((c) => c.name)).toEqual(["cache", "web", "api", "beta"]);
    expect(list[0].name).toBe("beta");
  });
});

describe("Histórico do servidor", () => {
  it("mostra hora em 24 h e dia/mês em 7 dias no fuso de Manaus", () => {
    const ms = Date.parse("2026-03-09T01:05:00Z");
    expect(axisTick(ms, "24h")).toBe("21:05");
    expect(axisTick(ms, "7d")).toBe("08/03");
    expect(axisTick(null, "24h")).toBe("—");
  });

  it("alinha séries pelo instante, preserva lacunas e descarta pontos sem data", () => {
    expect(historyRows({ netIn: [[3, 0], [1, null], [null, 9]], netOut: [[2, 42], [3, 5]] })).toEqual([
      { ms: 1, netIn: null }, { ms: 2, netOut: 42 }, { ms: 3, netIn: 0, netOut: 5 },
    ]);
    expect(historyRows({ cpu: [] })).toEqual([]);
  });
});
