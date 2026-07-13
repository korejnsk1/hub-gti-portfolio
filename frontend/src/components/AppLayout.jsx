import { Outlet } from "react-router-dom";
import { Suspense, useEffect, useState } from "react";
import AppSidebar from "./AppSidebar";

const COLLAPSE_KEY = "hd_sidebar_collapsed";

function ContentSpinner() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="animate-spin h-8 w-8 rounded-full border-4 border-brand-600 border-t-transparent" />
    </div>
  );
}

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "true");

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, String(collapsed));
  }, [collapsed]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950">
      <AppSidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((c) => !c)} />
      <div className={`transition-[padding] duration-200 ${collapsed ? "md:pl-16" : "md:pl-64"}`}>
        <Suspense fallback={<ContentSpinner />}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}
