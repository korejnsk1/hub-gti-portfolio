import { Monitor } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { CreateAssetModal } from "../assets/CreateAssetModal";
import backdropClose from "../../lib/backdropClose";

// depois reaproveita o formulário completo de CreateAssetModal (features/assets/CreateAssetModal.jsx).
export default function QuickAssetModal({ onClose, onCreate }) {
  const [subcategories, setSubcategories] = useState([]);
  const [subcategoryId, setSubcategoryId] = useState("");

  useEffect(() => {
    api.get("/asset-subcategories").then((res) => setSubcategories(res.data)).catch(() => {});
  }, []);

  const selected = subcategories.find((s) => s.id === Number(subcategoryId));

  if (selected) {
    return <CreateAssetModal subcategory={selected} onClose={onClose} onCreate={onCreate} bulkEnabled={false} />;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      {...backdropClose(onClose, { keep: true })}
    >
      <div className="card w-full max-w-sm p-6 space-y-4">
        <h3 className="font-semibold text-slate-900 dark:text-gray-100 flex items-center gap-2">
          <Monitor size={16} className="text-brand-600" /> Cadastrar novo ativo
        </h3>
        <div>
          <label className="field-label">Subcategoria *</label>
          <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} className="field-input text-sm" autoFocus>
            <option value="">Selecione...</option>
            {subcategories.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="flex justify-end">
          <button onClick={onClose} className="btn-secondary text-sm py-2 px-4">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// ── Modal de criação ──────────────────────────────────────────────────────────
