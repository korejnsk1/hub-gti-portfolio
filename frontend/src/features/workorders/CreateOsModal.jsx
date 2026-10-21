import { Check, ClipboardList, Monitor, Package, PackageCheck, Plus, UserCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Spinner } from "../../components/ui";
import DynamicField from "./DynamicField";
import QuickAssetModal from "./QuickAssetModal";
import backdropClose from "../../lib/backdropClose";

// Também usado pelo "Criar e vincular" do chamado (TicketDetailPage), com preTicketId.
export default function CreateOsModal({ onClose, onCreate, units, types, preTicketId = null, preTipoId = null, preAssetId = null, preAssetIds = null }) {
  const [tipoId, setTipoId]       = useState(preTipoId ?? types[0]?.id ?? "");
  const [formData, setFormData]   = useState({});
  const [unitId, setUnitId]       = useState("");
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState("");
  const [assetSearch, setAssetSearch]   = useState("");
  const [assetResults, setAssetResults] = useState([]);
  const [assetLoading, setAssetLoading] = useState(false);
  const [selectedAssets, setSelectedAssets] = useState([]);
  const [userAssets, setUserAssets] = useState([]);
  const [showQuickAsset, setShowQuickAsset] = useState(false);
  const [unitSearch, setUnitSearch]     = useState("");
  const [unitResults, setUnitResults]   = useState([]);
  const [unitLoading, setUnitLoading]   = useState(false);
  const [selectedUnits, setSelectedUnits] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [authSearch, setAuthSearch]     = useState("");
  const [authResults, setAuthResults]   = useState([]);
  const [authLoading, setAuthLoading]   = useState(false);
  const [selectedAuthorizer, setSelectedAuthorizer] = useState(null);
  const [recipientSearch, setRecipientSearch]   = useState("");
  const [recipientResults, setRecipientResults] = useState([]);
  const [recipientLoading, setRecipientLoading] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState(null);

  const selectedType = types.find((t) => t.id === Number(tipoId));
  const fields = selectedType?.fields ?? [];

  useEffect(() => {
    // preAssetId (singular, legado) e preAssetIds (lista separada por vírgula) — usados por
    // deep-links vindos de "Iniciar Entrega"/"Iniciar Devolução" para pré-selecionar um ou
    // vários ativos já vinculados à OS de origem.
    const ids = [...new Set([
      ...(preAssetId ? [Number(preAssetId)] : []),
      ...(preAssetIds ? preAssetIds.split(",").map(Number).filter(Boolean) : []),
    ])];
    if (ids.length === 0) return;
    Promise.all(ids.map((assetId) => api.get(`/assets/${assetId}`).then((res) => res.data).catch(() => null)))
      .then((results) => setSelectedAssets((prev) => {
        const merged = [...prev];
        for (const a of results) {
          if (a && !merged.some((x) => x.id === a.id)) merged.push(a);
        }
        return merged;
      }));
  }, [preAssetId, preAssetIds]);

  // Sugere os ativos já vinculados ao usuário que abriu o chamado de origem (ex: técnico
  // abre um Recolhimento a partir de um chamado — o computador do solicitante costuma já
  // estar cadastrado no parqueamento em nome dele)
  useEffect(() => {
    if (!preTicketId) return;
    api.get(`/tickets/${preTicketId}`)
      .then((res) => res.data.requesterId)
      .then((requesterId) => requesterId ? api.get("/assets", { params: { assignedUserId: requesterId, limit: 10 } }) : null)
      .then((res) => setUserAssets(res?.data?.assets ?? []))
      .catch(() => {});
  }, [preTicketId]);

  useEffect(() => {
    if (!assetSearch.trim()) { setAssetResults([]); setAssetLoading(false); return; }
    setAssetLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/assets", { params: { search: assetSearch, limit: 10 } });
        setAssetResults(res.data.assets ?? res.data);
      } catch {} finally { setAssetLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [assetSearch]);

  useEffect(() => {
    if (!unitSearch.trim()) { setUnitResults([]); setUnitLoading(false); return; }
    setUnitLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/inventory", { params: { search: unitSearch, status: "ATIVO", limit: 20, withUnits: true } });
        const flattened = (res.data.items ?? []).flatMap((item) => {
          // Itens com unidade individual (tombo/SN) — um resultado por unidade disponível.
          if ((item.totalUnits ?? 0) > 0) {
            return (item.units ?? [])
              .filter((u) => u.status === "DISPONIVEL")
              .map((u) => ({ kind: "unit", id: u.id, tombo: u.tombo, itemName: item.name, unitMeasure: item.unitMeasure }));
          }
          // Itens só por quantidade (sem tombo) — um resultado representando o item inteiro.
          if ((item.quantity ?? 0) > 0) {
            return [{ kind: "item", itemId: item.id, itemName: item.name, unitMeasure: item.unitMeasure, available: item.quantity }];
          }
          return [];
        });
        setUnitResults(flattened);
      } catch {} finally { setUnitLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [unitSearch]);

  useEffect(() => {
    if (!authSearch.trim()) { setAuthResults([]); setAuthLoading(false); return; }
    setAuthLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: authSearch, limit: 10 } });
        setAuthResults(res.data);
      } catch {} finally { setAuthLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [authSearch]);

  useEffect(() => {
    if (!recipientSearch.trim()) { setRecipientResults([]); setRecipientLoading(false); return; }
    setRecipientLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get("/users/search", { params: { q: recipientSearch, limit: 10 } });
        setRecipientResults(res.data);
      } catch {} finally { setRecipientLoading(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [recipientSearch]);

  function setField(key, val) {
    setFormData((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    if (selectedType?.requiresRecipientAuth && !selectedAuthorizer) {
      setErr("Selecione o responsável que deve autorizar esta OS");
      return;
    }
    if (selectedType?.requiresDeliveryTerm && !selectedRecipient) {
      setErr("Selecione o destinatário que deve aceitar o termo de recebimento");
      return;
    }
    setSaving(true);
    try {
      const res = await api.post("/work-orders", {
        tipoId:   Number(tipoId),
        formData,
        unitId:   unitId ? Number(unitId) : null,
        assetIds: selectedAssets.map((a) => a.id),
        inventoryUnitIds: selectedUnits.map((u) => u.id),
        inventoryItemQuantities: selectedItems.map((it) => ({ itemId: it.itemId, quantity: it.quantity })),
        ticketId: preTicketId ? Number(preTicketId) : null,
        authorizerId: selectedType?.requiresRecipientAuth ? selectedAuthorizer?.id ?? null : null,
        recipientId: selectedType?.requiresDeliveryTerm ? selectedRecipient?.id ?? null : null,
      });
      onCreate(res.data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao criar OS");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-600 dark:text-brand-400">
            <ClipboardList size={20} />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-gray-100">Nova Ordem de Serviço</h3>
            <p className="text-xs text-slate-500 dark:text-gray-400">Campos com * são obrigatórios</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="field-label">Tipo *</label>
              <select
                value={tipoId}
                onChange={(e) => { setTipoId(e.target.value); setFormData({}); setSelectedAuthorizer(null); setAuthSearch(""); setAuthResults([]); setSelectedRecipient(null); setRecipientSearch(""); setRecipientResults([]); setSelectedUnits([]); setSelectedItems([]); setUnitSearch(""); setUnitResults([]); }}
                className="field-input"
                required
              >
                {types.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Núcleo responsável</label>
              <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className="field-input">
                <option value="">A definir</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </div>
          </div>

          {/* Ativos — vários itens podem ser vinculados à mesma OS (ex: termo de entrega com uma tabela de itens) */}
          <div>
            <label className="field-label flex items-center gap-1.5"><Monitor size={12} /> Ativos <span className="text-slate-400 font-normal">(opcional)</span></label>

            {selectedAssets.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {selectedAssets.map((a) => (
                  <span key={a.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                    <Monitor size={12} className="text-brand-500 shrink-0" />
                    {a.tombo && <span className="text-xs font-mono text-slate-500 dark:text-gray-400">{a.tombo}</span>}
                    <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{a.hostname}</span>
                    <button type="button" onClick={() => setSelectedAssets((prev) => prev.filter((x) => x.id !== a.id))} className="text-slate-400 hover:text-red-500 transition">
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {userAssets.filter((a) => !selectedAssets.some((s) => s.id === a.id)).length > 0 && (
              <div className="mb-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-900/20 p-2 space-y-1">
                <p className="text-xs font-medium text-brand-700 dark:text-brand-400 px-1">Ativos deste usuário</p>
                {userAssets.filter((a) => !selectedAssets.some((s) => s.id === a.id)).map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => setSelectedAssets((prev) => [...prev, a])}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-gray-800 transition flex items-center gap-2"
                  >
                    {a.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{a.tombo}</span>}
                    <span className="text-sm text-slate-700 dark:text-gray-300">{a.hostname}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="relative">
              <input
                type="text"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Buscar por tombo ou hostname para adicionar..."
                className="field-input pr-8"
              />
              {assetLoading && (
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                  <Spinner className="h-4 w-4" />
                </div>
              )}
              {assetResults.filter((a) => !selectedAssets.some((s) => s.id === a.id)).length > 0 && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                  {assetResults.filter((a) => !selectedAssets.some((s) => s.id === a.id)).map((a) => (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => { setSelectedAssets((prev) => [...prev, a]); setAssetSearch(""); setAssetResults([]); }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                    >
                      {a.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{a.tombo}</span>}
                      <span className="text-sm text-slate-700 dark:text-gray-300">{a.hostname}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* "Nenhum encontrado" + link pro Parqueamento */}
            {!assetLoading && assetSearch.trim() && assetResults.length === 0 && (
              <div className="mt-1.5 flex items-center justify-between">
                <span className="text-xs text-slate-400 dark:text-gray-500">Nenhum ativo encontrado.</span>
                <a
                  href="/painel/ativos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
                >
                  <Plus size={11} /> Cadastrar no Parqueamento
                </a>
              </div>
            )}

            {/* Equipamento ainda não catalogado — cadastro embutido, sem sair do formulário */}
            {selectedType?.name === "Manutenção" && (
              <button
                type="button"
                onClick={() => setShowQuickAsset(true)}
                className="mt-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
              >
                <Plus size={11} /> Cadastrar novo ativo
              </button>
            )}
          </div>

          {/* Estoque — puxa unidades/itens disponíveis direto do almoxarifado, promovendo-os a
              Ativo ao criar a OS. Só faz sentido em tipos que liberam o ativo (entrega). */}
          {selectedType?.releasesAssetOnLink && (
            <div>
              <label className="field-label flex items-center gap-1.5"><Package size={12} /> Itens do Estoque <span className="text-slate-400 font-normal">(opcional)</span></label>

              {(selectedUnits.length > 0 || selectedItems.length > 0) && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {selectedUnits.map((u) => (
                    <span key={`unit-${u.id}`} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                      <Package size={12} className="text-brand-500 shrink-0" />
                      {u.tombo && <span className="text-xs font-mono text-slate-500 dark:text-gray-400">{u.tombo}</span>}
                      <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{u.itemName}</span>
                      <button type="button" onClick={() => setSelectedUnits((prev) => prev.filter((x) => x.id !== u.id))} className="text-slate-400 hover:text-red-500 transition">
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                  {selectedItems.map((it) => (
                    <span key={`item-${it.itemId}`} className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2.5 py-1.5">
                      <Package size={12} className="text-brand-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{it.itemName}</span>
                      <input
                        type="number"
                        min={1}
                        max={it.available}
                        value={it.quantity}
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(it.available, Number(e.target.value) || 1));
                          setSelectedItems((prev) => prev.map((x) => x.itemId === it.itemId ? { ...x, quantity: v } : x));
                        }}
                        className="w-12 rounded border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-1 py-0.5 text-xs text-center"
                      />
                      <span className="text-xs text-slate-400 dark:text-gray-500">{it.unitMeasure}</span>
                      <button type="button" onClick={() => setSelectedItems((prev) => prev.filter((x) => x.itemId !== it.itemId))} className="text-slate-400 hover:text-red-500 transition">
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative">
                <input
                  type="text"
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                  placeholder="Buscar por item ou tombo para adicionar..."
                  className="field-input pr-8"
                />
                {unitLoading && (
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    <Spinner className="h-4 w-4" />
                  </div>
                )}
                {(() => {
                  const pending = unitResults.filter((r) =>
                    r.kind === "unit"
                      ? !selectedUnits.some((s) => s.id === r.id)
                      : !selectedItems.some((s) => s.itemId === r.itemId),
                  );
                  if (pending.length === 0) return null;
                  return (
                    <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                      {pending.map((r) => (
                        <button
                          type="button"
                          key={r.kind === "unit" ? `unit-${r.id}` : `item-${r.itemId}`}
                          onClick={() => {
                            if (r.kind === "unit") {
                              setSelectedUnits((prev) => [...prev, r]);
                            } else {
                              setSelectedItems((prev) => [...prev, { itemId: r.itemId, itemName: r.itemName, unitMeasure: r.unitMeasure, available: r.available, quantity: 1 }]);
                            }
                            setUnitSearch(""); setUnitResults([]);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          {r.kind === "unit"
                            ? (r.tombo && <span className="text-xs font-mono text-slate-400 dark:text-gray-500">{r.tombo}</span>)
                            : <span className="text-xs text-slate-400 dark:text-gray-500">{r.available} {r.unitMeasure}</span>
                          }
                          <span className="text-sm text-slate-700 dark:text-gray-300">{r.itemName}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {!unitLoading && unitSearch.trim() && unitResults.length === 0 && (
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-xs text-slate-400 dark:text-gray-500">Nenhum item disponível encontrado.</span>
                  <a
                    href="/painel/inventario"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-0.5"
                  >
                    <Plus size={11} /> Ver Estoque
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Autorizador (obrigatório para tipos que exigem autorização do destinatário) */}
          {selectedType?.requiresRecipientAuth && (
            <div>
              <label className="field-label flex items-center gap-1.5"><UserCheck size={12} /> Autorizador *</label>
              {selectedAuthorizer ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedAuthorizer.name}</span>
                  <button type="button" onClick={() => setSelectedAuthorizer(null)} className="text-slate-400 hover:text-red-500 transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={authSearch}
                    onChange={(e) => setAuthSearch(e.target.value)}
                    placeholder="Buscar usuário por nome..."
                    className="field-input pr-8"
                  />
                  {authLoading && (
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                      <Spinner className="h-4 w-4" />
                    </div>
                  )}
                  {authResults.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                      {authResults.map((u) => (
                        <button
                          type="button"
                          key={u.id}
                          onClick={() => { setSelectedAuthorizer(u); setAuthSearch(""); setAuthResults([]); }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!authLoading && authSearch.trim() && authResults.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Destinatário (obrigatório para tipos que exigem termo eletrônico de recebimento) */}
          {selectedType?.requiresDeliveryTerm && (
            <div>
              <label className="field-label flex items-center gap-1.5"><PackageCheck size={12} /> Destinatário *</label>
              {selectedRecipient ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-sm font-medium text-slate-800 dark:text-gray-100">{selectedRecipient.name}</span>
                  <button type="button" onClick={() => setSelectedRecipient(null)} className="text-slate-400 hover:text-red-500 transition">
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    value={recipientSearch}
                    onChange={(e) => setRecipientSearch(e.target.value)}
                    placeholder="Buscar usuário por nome..."
                    className="field-input pr-8"
                  />
                  {recipientLoading && (
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
                      <Spinner className="h-4 w-4" />
                    </div>
                  )}
                  {recipientResults.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 top-full mt-1 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg max-h-48 overflow-y-auto">
                      {recipientResults.map((u) => (
                        <button
                          type="button"
                          key={u.id}
                          onClick={() => { setSelectedRecipient(u); setRecipientSearch(""); setRecipientResults([]); }}
                          className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-gray-800 transition flex items-center gap-2"
                        >
                          <span className="text-sm text-slate-700 dark:text-gray-300">{u.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {!recipientLoading && recipientSearch.trim() && recipientResults.length === 0 && (
                    <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">Nenhum usuário encontrado.</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chamado vinculado (quando vindo de uma OS anterior) */}
          {preTicketId && (
            <div className="flex items-center gap-2 rounded-xl bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 px-3 py-2 text-xs text-brand-700 dark:text-brand-300">
              <Check size={13} className="shrink-0" />
              OS será vinculada ao chamado selecionado
            </div>
          )}

          {fields.map((field) => (
            <DynamicField
              key={field.key}
              field={field}
              value={formData[field.key]}
              onChange={(val) => setField(field.key, val)}
            />
          ))}

          {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
            <button
              type="submit" disabled={saving || !tipoId || (selectedType?.requiresRecipientAuth && !selectedAuthorizer)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold transition disabled:opacity-60"
            >
              {saving ? <Spinner className="h-4 w-4" /> : <Plus size={14} />}
              Criar OS
            </button>
          </div>
        </form>
      </div>
      {showQuickAsset && (
        <QuickAssetModal
          onClose={() => setShowQuickAsset(false)}
          onCreate={(asset) => { setSelectedAssets((prev) => [...prev, asset]); setShowQuickAsset(false); }}
        />
      )}
    </div>
  );
}
