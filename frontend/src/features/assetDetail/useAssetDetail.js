import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { NAV_STORAGE_KEY } from "./constants";

// Dados e ações da página de um ativo do Parqueamento: carregar (e lembrar onde ele fica no catálogo,
// para o "Voltar" abrir na subcategoria certa), editar, foto e vínculo com o estoque.

export default function useAssetDetail(id) {
  const { user } = useAuth();
  const [asset, setAsset] = useState(null);
  const [types, setTypes] = useState([]);
  const [loadErr, setLoadErr] = useState(false);
  const [err, setErr] = useState("");
  const [allSubcategories, setAllSubcategories] = useState([]);

  const load = useCallback(async () => {
    setLoadErr(false);
    try {
      const [assetRes, typesRes] = await Promise.all([api.get(`/assets/${id}`), api.get("/work-order-types")]);
      setAsset(assetRes.data);
      setTypes(typesRes.data);
      if (assetRes.data.subcategory) {
        sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({
          dept: assetRes.data.subcategory.category?.department ?? null,
          cat: assetRes.data.subcategory.category ?? null,
          sub: assetRes.data.subcategory,
        }));
      }
    } catch {
      setLoadErr(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // ── Edição ──
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [attrs, setAttrs] = useState({});
  const [saving, setSaving] = useState(false);

  function startEdit() {
    setForm({
      tombo: asset.tombo, hostname: asset.hostname, status: asset.status, setor: asset.setor || "",
      responsavel: asset.responsavel || "", notes: asset.notes || "", subcategoryId: asset.subcategory?.id ?? "",
    });
    setAttrs(asset.attributes ?? {});
    setEditing(true);
    setErr("");
    if (allSubcategories.length === 0) api.get("/asset-subcategories").then((r) => setAllSubcategories(r.data)).catch(() => {});
  }
  const cancelEdit = () => { setEditing(false); setErr(""); };

  async function saveEdit() {
    setSaving(true);
    setErr("");
    try {
      const res = await api.patch(`/assets/${id}`, {
        tombo: form.tombo || null, hostname: form.hostname || null, status: form.status, setor: form.setor || null,
        responsavel: form.responsavel || null, notes: form.notes || null,
        subcategoryId: form.subcategoryId ? Number(form.subcategoryId) : null, attributes: attrs,
      });
      setAsset(res.data);
      setEditing(false);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  const editingSubcategory = allSubcategories.find((s) => s.id === Number(form.subcategoryId)) ?? asset?.subcategory;
  const edit = {
    editing, form, attrs, saving, allSubcategories, subcategory: editingSubcategory,
    setField: (k, v) => setForm((p) => ({ ...p, [k]: v })),
    setAttr: (k, v) => setAttrs((p) => ({ ...p, [k]: v })),
    start: startEdit, cancel: cancelEdit, save: saveEdit,
  };

  // ── Foto ──
  const [photoBusy, setPhotoBusy] = useState(false);
  async function uploadPhoto(file) {
    if (!file) return;
    setPhotoBusy(true);
    try {
      const body = new FormData();
      body.append("photo", file);
      setAsset((await api.post(`/assets/${id}/photo`, body, { headers: { "Content-Type": "multipart/form-data" } })).data);
    } catch (e) {
      setErr(e.response?.data?.error || "Erro ao enviar foto");
    } finally {
      setPhotoBusy(false);
    }
  }
  async function removePhoto() {
    setPhotoBusy(true);
    try { setAsset((await api.delete(`/assets/${id}/photo`)).data); } catch (e) { setErr(e.response?.data?.error || "Erro ao remover foto"); } finally { setPhotoBusy(false); }
  }

  async function unlinkInventory() {
    try { setAsset((await api.patch(`/assets/${id}`, { inventoryItemId: null })).data); } catch (e) { setErr(e.response?.data?.error || "Erro ao desvincular"); }
  }

  return {
    asset, setAsset, types, loadErr, load, err, setErr, isAdmin: user?.role === "ADMIN",
    edit, photoBusy, uploadPhoto, removePhoto, unlinkInventory,
  };
}
