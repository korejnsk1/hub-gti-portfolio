import { EventEmitter } from "node:events";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../lib/api";
import useTicketsData from "../tickets/useTicketsData";
import useWorkOrdersData from "../workorders/useWorkOrdersData";
import BoardLoadError from "./BoardLoadError";

const socket = { current: new EventEmitter() };
vi.mock("../../context/SocketContext", () => ({ useSocket: () => socket, useOnReconnect: () => {} }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: 1, role: "ADMIN" } }) }));
vi.mock("../../context/ToastContext", () => ({ useToast: () => vi.fn() }));

let root, data, get;

// O projeto roda o Vitest em Node. O componente só executa o hook, sem criar elementos.
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", { HTMLIFrameElement: class {} });
  vi.stubGlobal("localStorage", { getItem: vi.fn(), setItem: vi.fn() });
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  const container = Object.assign(new EventTarget(), { nodeType: 1, tagName: "DIV", ownerDocument: document });
  root = createRoot(container);
  get = vi.spyOn(api, "get").mockImplementation(async (url) => ({
    data: url === "/tickets" ? { tickets: [], nextCursor: null } : [],
  }));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Probe({ useData, filters }) {
  data = useData({ history: { histRange: "0", ...filters }, historyActive: false, ...filters });
  return null;
}

const render = (useData, filters = {}) => act(async () => {
  root.render(createElement(Probe, { useData, filters }));
});

it("oferece nova tentativa e só sinaliza dados desatualizados quando há dados anteriores", () => {
  const alert = (stale) => renderToStaticMarkup(createElement(BoardLoadError, { error: true, options: {}, stale }));
  expect(alert(false)).toContain('role="alert"');
  expect(alert(false)).toContain("Tentar de novo");
  expect(alert(false)).not.toContain("desatualizados");
  expect(alert(true)).toContain("desatualizados");
});

it("inclui o chamado ativo antigo e reaberto da página seguinte sem duplicá-lo", async () => {
  const old = { id: 1, status: "PAUSADO", reopenedAt: "2026-01-01" };
  get.mockImplementation(async (url, { params }) => {
    if (url !== "/tickets") return { data: [] };
    if (params.status || params.reopened) return { data: { tickets: [], nextCursor: null } };
    if (params.cursor) return { data: { tickets: [old], nextCursor: null } };
    return { data: { tickets: [{ id: 2, status: "OPEN" }], nextCursor: 2 } };
  });
  await render(useTicketsData);
  expect(data.tickets.map((t) => t.id)).toEqual([2, 1]);
  expect(data.reopenedTickets).toEqual([old]);
  expect(get).toHaveBeenCalledWith("/tickets", expect.objectContaining({
    params: expect.objectContaining({ active: "true", cursor: 2 }),
  }));
});

it("inclui a OS em andamento mesmo atrás de 500 abertas", async () => {
  const orders = Array.from({ length: 501 }, (_, i) => ({ id: i + 1, status: i < 500 ? "ABERTA" : "EM_ANDAMENTO" }));
  get.mockImplementation(async (_, { params } = {}) => {
    const offset = params?.offset || 0;
    return { data: params?.statuses === "ABERTA,EM_ANDAMENTO" ? orders.slice(offset, offset + params.limit) : [] };
  });
  await render(useWorkOrdersData);
  expect(data.orders).toHaveLength(501);
  expect(data.orders[500]).toEqual(orders[500]);
});

it("atualiza só a OS do evento repetido, inclusive no cache", async () => {
  vi.useFakeTimers();
  const other = { id: 1, status: "ABERTA" };
  const updated = { id: 2, status: "EM_ANDAMENTO" };
  get.mockImplementation(async (_, { params }) => {
    if (params?.id) return { data: [updated] };
    return { data: params?.statuses === "ABERTA,EM_ANDAMENTO" ? [other, { ...other, id: 2 }] : [] };
  });
  await render(useWorkOrdersData);
  get.mockClear();
  await act(async () => {
    socket.current.emit("workorder:updated", { id: 2 });
    socket.current.emit("workorder:updated", { id: 2 });
    vi.advanceTimersByTime(2000);
  });
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][1].params).toEqual({ id: 2 });
  expect(data.orders).toEqual(expect.arrayContaining([updated, other]));
  expect(data.orders).toHaveLength(2);
  expect(JSON.parse(localStorage.setItem.mock.lastCall[1])).toEqual(data.orders);
});

it("não encerra o loading nem publica erro da categoria anterior durante o novo filtro", async () => {
  const pending = {};
  get.mockImplementation(async (url, { params }) => {
    if (url !== "/tickets") return { data: [] };
    if (params.status || params.reopened) return { data: { tickets: [] } };
    return new Promise((resolve, reject) => { pending[params.categoryId] = { resolve, reject }; });
  });
  await render(useTicketsData, { categoryFilter: "1" });
  await render(useTicketsData, { categoryFilter: "2" });
  await act(async () => { pending[1].reject(new Error("Atrasada")); });
  expect(data.loading).toBe(true);
  expect(data.error).toBeFalsy();
  await act(async () => { pending[2].resolve({ data: { tickets: [{ id: 2, status: "OPEN" }] } }); });
  expect(data.tickets.map((t) => t.id)).toEqual([2]);
  expect(data.loading).toBe(false);
});

describe.each([
  ["chamados", useTicketsData, "/tickets", "tickets", { id: 7, status: "OPEN" }],
  ["OS", useWorkOrdersData, "/work-orders", "orders", { id: 7, status: "ABERTA" }],
])("%s", (_, useData, path, field, row) => {
  function response(rows) {
    return { data: path === "/tickets" ? { tickets: rows, nextCursor: null } : rows };
  }
  function active(params) {
    return !params.status && !params.reopened && !params.closedFrom;
  }

  it("sai da carga inicial com erro, permite repetir e preserva os dados se a atualização falhar", async () => {
    let fail = true;
    get.mockImplementation(async (url, { params } = {}) => {
      if (url !== path) return { data: [] };
      if (!active(params)) return response([]);
      if (fail) throw new Error("Indisponível");
      return response([row]);
    });
    await render(useData);
    expect(data.error).toBeTruthy();
    expect(data.loading).toBe(false);
    fail = false;
    await act(async () => { await data.reload(); });
    expect(data.error).toBeFalsy();
    expect(data[field]).toEqual([row]);
    fail = true;
    await act(async () => { await data.reload(); });
    expect(data.error).toBeTruthy();
    expect(data[field]).toEqual([row]);
    expect(data.refreshing).toBeFalsy();
  });

  it("descarta a resposta de uma carga anterior depois de atualizar", async () => {
    let finish;
    get.mockImplementation(async (url, { params } = {}) => {
      if (url !== path) return { data: [] };
      if (!active(params)) return response([]);
      if (!finish) return new Promise((resolve) => { finish = resolve; });
      return response([row]);
    });
    await render(useData);
    await act(async () => { await data.reload(); });
    await act(async () => { finish(response([{ ...row, id: 3 }])); });
    expect(data[field]).toEqual([row]);
    expect(data.loading).toBe(false);
    if (field === "orders") expect(localStorage.setItem).toHaveBeenCalledTimes(1);
  });

  it("mantém só o histórico do filtro mais novo e ignora a falha atrasada", async () => {
    let reject;
    get.mockImplementation(async (url, { params } = {}) => {
      if (url !== path) return { data: [] };
      if (!params.unitId) return response([]);
      if (params.unitId === "1") return new Promise((_, fail) => { reject = fail; });
      return response([row]);
    });
    await render(useData, { historyActive: true, unitFilter: "1" });
    await render(useData, { historyActive: true, unitFilter: "2" });
    await act(async () => { reject(new Error("Atrasada")); });
    expect(data.history).toEqual([row]);
    expect(data.histError).toBeFalsy();
    expect(data.histLoading).toBe(false);
  });

  it("repete a página do histórico que falhou sem perder a primeira", async () => {
    const first = Array.from({ length: 50 }, (_, i) => ({ ...row, id: i + 1 }));
    let fail = true;
    get.mockImplementation(async (url, { params }) => {
      if (url !== path) return { data: [] };
      if (params.limit !== 50) return response([]);
      if (!params.offset && !params.cursor) {
        return path === "/tickets" ? { data: { tickets: first, nextCursor: 50 } } : response(first);
      }
      if (fail) throw new Error("Indisponível");
      return response([{ ...row, id: 51 }]);
    });
    await render(useData, { historyActive: true });
    await act(async () => { await data.loadMoreHistory(); });
    expect(data.histError).toBeTruthy();
    expect(data.histLoading).toBe(false);
    expect(data.history).toHaveLength(50);
    fail = false;
    await act(async () => { await data.reload(); });
    expect(data.histError).toBeFalsy();
    expect(data.history).toHaveLength(51);
  });

  it("agrupa eventos de OS e só recarrega ao voltar se a aba ficou oculta", async () => {
    vi.useFakeTimers();
    await render(useData);
    const initial = get.mock.calls.filter(([url]) => url === path).length;
    get.mockClear();
    await act(async () => {
      socket.current.emit("workorder:created", {});
      socket.current.emit("workorder:updated", { id: 2 });
      vi.advanceTimersByTime(900);
    });
    expect(get).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1100); });
    expect(get).toHaveBeenCalledTimes(initial);
    get.mockClear();
    await act(async () => {
      socket.current.emit("workorder:updated", { id: 2 });
      document.visibilityState = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
      socket.current.emit("workorder:created", {});
      vi.advanceTimersByTime(3000);
    });
    expect(get).not.toHaveBeenCalled();
    await act(async () => {
      document.visibilityState = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(3000);
    });
    expect(get).toHaveBeenCalledTimes(initial);
    get.mockClear();
    await act(async () => {
      socket.current.emit("workorder:updated", { id: 2 });
      root.render(null);
    });
    vi.advanceTimersByTime(3000);
    expect(get).not.toHaveBeenCalled();
    expect(socket.current.listenerCount("workorder:updated")).toBe(0);
  });
});
