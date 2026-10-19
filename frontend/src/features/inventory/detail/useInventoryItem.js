import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";

// Dados e ações da página de um item do estoque: carregar, editar, apagar e gerir os tombos (unidades).
// Quem chama decide quando perguntar "tem certeza?"; aqui só se executa.

export default function useInventoryItem(id) {
  const nav = useNavigate();
  const { user } = useAuth();
  const addToast = useToast();
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState([]);
  const [assetSubcategories, setAssetSubcategories] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItem((await api.get(`/inventory/${id}`)).data);
    } catch {
      addToast({ message: "Item não encontrado.", type: "error" });
      nav("/painel/inventario");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get("/inventory/categories").then((r) => setCategories(r.data)).catch(() => {});
    api.get("/asset-subcategories").then((r) => setAssetSubcategories(r.data)).catch(() => {});
  }, []);

  const errorToast = (e, fallback) => addToast({ message: e.response?.data?.error || fallback, type: "error" });

  return {
    item, loading, categories, assetSubcategories, isAdmin: user?.role === "ADMIN",
    unitAdded: (unit) => { addToast({ message: "Unidade adicionada!", type: "success" }); setItem((p) => ({ ...p, units: [...(p.units || []), unit] })); },
    saved: (updated) => { addToast({ message: "Item atualizado!", type: "success" }); setItem((p) => ({ ...p, ...updated })); },

    async saveUnit(unitId, body) {
      try {
        const updated = (await api.patch(`/inventory/units/${unitId}`, body)).data;
        setItem((p) => ({ ...p, units: p.units.map((x) => (x.id === updated.id ? updated : x)) }));
        return updated;
      } catch (e) { errorToast(e, "Erro ao salvar."); return null; }
    },
    async deleteUnit(unitId) {
      try {
        await api.delete(`/inventory/units/${unitId}`);
        addToast({ message: "Unidade removida.", type: "success" });
        setItem((p) => ({ ...p, units: p.units.filter((u) => u.id !== unitId) }));
        return true;
      } catch (e) { errorToast(e, "Erro ao excluir."); return false; }
    },
    async deleteItem() {
      try {
        await api.delete(`/inventory/${item.id}`);
        addToast({ message: "Item excluído.", type: "success" });
        nav("/painel/inventario");
        return true;
      } catch (e) { errorToast(e, "Erro ao excluir."); return false; }
    },
  };
}
