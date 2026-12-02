import { describe, expect, it } from "vitest";
import {
  TONE, colorOf, detailLevel, diskPct, groupSummary, hiddenHosts, legendCounts, miniToWorld, miniTransform, osClass, toggleCollapsed,
  uptimeHours, visibleRect,
} from "./hostView";

const host = (over = {}) => ({ id: 1, status: "online", os: "Microsoft Windows 11 Pro (build 22631)", ram: 16, disk: { total: 500, used: 100 }, uptime: "3d 4h", ...over });

describe("nível de detalhe pelo zoom", () => {
  it("ponto longe, nome no meio, cartão perto", () => {
    expect(detailLevel(0.19)).toBe("dot");
    expect(detailLevel(0.4)).toBe("name");
    expect(detailLevel(0.6)).toBe("full");
    expect(detailLevel(1.5)).toBe("full");
  });
});

describe("cores por critério", () => {
  it("situação", () => {
    expect(colorOf(host(), "status").color).toBe(TONE.green);
    expect(colorOf(host({ status: "warning" }), "status").tone).toBe("amber");
    expect(colorOf(host({ status: "offline" }), "status").tone).toBe("gray");
    expect(colorOf(host({ status: "offline", stale: true }), "status").tone).toBe("dark");
  });

  it("disco pelo uso, com o valor", () => {
    expect(diskPct(host({ disk: { total: 500, used: 471 } }))).toBe(94);
    expect(colorOf(host({ disk: { total: 500, used: 471 } }), "disk")).toMatchObject({ tone: "red", value: "94%" });
    expect(colorOf(host({ disk: { total: 100, used: 80 } }), "disk").tone).toBe("amber");
    expect(colorOf(host({ disk: null }), "disk").tone).toBe("gray");
  });

  it("memória", () => {
    expect(colorOf(host({ ram: 4 }), "ram")).toMatchObject({ tone: "red", value: "4 GB" });
    expect(colorOf(host({ ram: 8 }), "ram").tone).toBe("amber");
    expect(colorOf(host({ ram: 32 }), "ram").tone).toBe("green");
    expect(colorOf(host({ ram: null }), "ram").tone).toBe("gray");
  });

  it("sistema pelo suporte da Microsoft", () => {
    expect(osClass("Windows 11 Pro (build 22631)")).toEqual({ tone: "green", short: "Win 11" });
    expect(osClass("Windows 10 Pro (build 19045)")).toEqual({ tone: "red", short: "Win 10" });
    expect(osClass("Windows Server 2016 Standard").tone).toBe("amber");
    expect(osClass("Windows Server 2022 Standard")).toEqual({ tone: "green", short: "Srv 2022" });
    expect(osClass("Windows Server 2012 R2").tone).toBe("red");
    expect(osClass("Linux 5.15").tone).toBe("blue");
    expect(osClass(null).tone).toBe("gray");
  });

  it("tempo ligado; desligado fica cinza", () => {
    expect(uptimeHours("3d 4h")).toBe(76);
    expect(uptimeHours("12h")).toBe(12);
    expect(uptimeHours("45min")).toBeCloseTo(0.75);
    expect(uptimeHours(null)).toBeNull();
    expect(colorOf(host({ uptime: "41d 7h" }), "uptime")).toMatchObject({ tone: "red", value: "41d" });
    expect(colorOf(host({ uptime: "9d" }), "uptime").tone).toBe("amber");
    expect(colorOf(host({ uptime: "5h" }), "uptime")).toMatchObject({ tone: "green", value: "5h" });
    expect(colorOf(host({ status: "offline", uptime: "41d" }), "uptime").tone).toBe("gray");
  });

  it("segurança pelo pior aviso aberto; grupo pela cor dele", () => {
    expect(colorOf(host(), "security", { signals: { open: [], worst: 0 } }).tone).toBe("green");
    expect(colorOf(host(), "security", { signals: { open: [{}], worst: 3 } })).toMatchObject({ tone: "amber", value: "1 aviso" });
    expect(colorOf(host(), "security", { signals: { open: [{}, {}], worst: 5 } }).tone).toBe("red");
    expect(colorOf(host(), "group", { group: { color: "#123456" } }).color).toBe("#123456");
    expect(colorOf(host(), "group").tone).toBe("gray");
  });

  it("conta quantos computadores em cada cor", () => {
    const hosts = [host({ id: 1, ram: 4 }), host({ id: 2, ram: 4 }), host({ id: 3, ram: 16 })];
    expect(legendCounts(hosts, "ram", () => ({}))).toEqual({ red: 2, green: 1 });
  });
});

describe("grupos recolhidos", () => {
  const groups = [{ id: 1, hostIds: [1, 2] }, { id: 2, hostIds: [3] }];
  it("alterna e esconde só os computadores dos recolhidos", () => {
    expect(toggleCollapsed([1], 2)).toEqual([1, 2]);
    expect(toggleCollapsed([1, 2], 1)).toEqual([2]);
    expect([...hiddenHosts(groups, [1])]).toEqual([1, 2]);
    expect(hiddenHosts(groups, []).size).toBe(0);
  });
  it("resume a bolha", () => {
    const byId = new Map([[1, host({ id: 1, status: "offline" })], [2, host({ id: 2 })]]);
    const signals = { 1: { maintenance: { status: "ABERTA" }, open: [] }, 2: { maintenance: null, open: [{}] } };
    expect(groupSummary(groups[0], byId, signals)).toEqual({ total: 2, offline: 1, stale: 0, maintenance: 1, security: 1 });
  });
});

describe("minimapa", () => {
  it("cabe o mundo no quadro e volta do quadro para o mundo", () => {
    const t = miniTransform({ minX: -1000, minY: -500, maxX: 1000, maxY: 500 }, 200, 120, 0);
    expect(t.s).toBeCloseTo(0.1);
    const p = miniToWorld(t, 100, 60);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
  });
  it("área visível em coordenadas do mundo", () => {
    expect(visibleRect({ x: 100, y: 50, k: 0.5 }, { width: 800, height: 600 })).toEqual({ x: -200, y: -100, w: 1600, h: 1200 });
  });
});
