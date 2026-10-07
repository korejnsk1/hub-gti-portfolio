// Estado vazio: ícone, título, explicação curta e (opcional) uma ação.

export default function EmptyState({ icon: Icon, title, description, action, tone = "neutral" }) {
  const iconCls = tone === "warning"
    ? "text-amber-500"
    : "text-slate-300 dark:text-gray-700";
  return (
    <div className="card px-6 py-12 text-center">
      {Icon && <Icon size={40} className={`mx-auto mb-3 ${iconCls}`} />}
      <div className="font-medium text-slate-700 dark:text-gray-200">{title}</div>
      {description && <div className="mx-auto mt-1.5 max-w-md text-sm text-slate-400 dark:text-gray-500">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
