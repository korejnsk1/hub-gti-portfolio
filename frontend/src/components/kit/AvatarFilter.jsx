import Avatar from "./Avatar";
import Popover from "./Popover";

// Grupo de avatares (técnicos) que funciona como filtro (clicar liga/desliga), como no
// Jira. `avatars` = [{ id, name, count }] já ordenado; mostra os primeiros e o resto num "+N".

const MAX_VISIBLE = 6;

export default function AvatarFilter({ avatars, value, onChange, label = "Filtrar" }) {
  if (avatars.length === 0) return null;
  const shown = avatars.slice(0, MAX_VISIBLE);
  const rest = avatars.slice(MAX_VISIBLE);
  const toggle = (id) => onChange(value === String(id) ? "" : String(id));

  return (
    <div className="flex items-center" role="group" aria-label={label}>
      <div className="flex -space-x-1.5">
        {shown.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => toggle(a.id)}
            title={`${a.name} · ${a.count} ativo${a.count !== 1 ? "s" : ""}`}
            aria-pressed={value === String(a.id)}
            className="rounded-full transition hover:z-10 hover:-translate-y-0.5"
          >
            <Avatar name={a.name} userId={a.id} size="lg" ring={value === String(a.id)} className="border-2 border-white dark:border-gray-950" />
          </button>
        ))}
      </div>
      {rest.length > 0 && (
        <Popover
          width="w-56"
          className="ml-1"
          trigger={({ toggle: open }) => (
            <button
              type="button"
              onClick={open}
              className="flex h-8 min-w-8 items-center justify-center rounded-full bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
              title="Mais técnicos"
            >
              +{rest.length}
            </button>
          )}
        >
          {({ close }) => (
            <ul className="-m-2 space-y-0.5">
              {rest.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => { toggle(a.id); close(); }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-gray-800 ${
                      value === String(a.id) ? "bg-brand-50 dark:bg-brand-900/20" : ""
                    }`}
                  >
                    <Avatar name={a.name} userId={a.id} size="sm" />
                    <span className="flex-1 truncate text-slate-700 dark:text-gray-200">{a.name}</span>
                    <span className="text-xs text-slate-400">{a.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover>
      )}
    </div>
  );
}
