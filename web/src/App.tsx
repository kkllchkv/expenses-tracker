import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { setUnauthorizedHandler, token } from "./api.ts";
import { Budgets } from "./Budgets.tsx";
import { Categories } from "./Categories.tsx";
import { ExpenseDialog } from "./ExpenseDialog.tsx";
import { Home } from "./Home.tsx";
import { Schedules } from "./Schedules.tsx";
import { SignIn } from "./SignIn.tsx";
import { Transactions } from "./Transactions.tsx";

const PAGES = [
  { path: "/", title: "Home" },
  { path: "/transactions", title: "Transactions" },
  { path: "/scheduled", title: "Scheduled" },
  { path: "/budgets", title: "Budgets" },
  { path: "/categories", title: "Categories" },
];

export function App() {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => Boolean(token.get()));
  const [adding, setAdding] = useState(false);
  const { pathname } = useLocation();

  const signOut = () => {
    token.clear();
    client.clear();
    setAdding(false);
    setSignedIn(false);
  };
  useEffect(() => setUnauthorizedHandler(signOut), []);

  useEffect(() => {
    if (!signedIn) return;
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.code !== "KeyN" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target instanceof Element && target.closest("input, select, textarea, dialog")) return;
      event.preventDefault();
      setAdding(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [signedIn]);

  if (!signedIn) return <SignIn onSignedIn={() => setSignedIn(true)} />;

  return (
    <div className="min-h-screen pb-24 md:flex md:pb-0">
      <nav className="fixed inset-x-2 bottom-2 z-10 flex gap-1 rounded-3xl bg-panel p-2 md:sticky md:top-2 md:m-2 md:h-[calc(100vh-1rem)] md:w-60 md:flex-col md:p-3">
        <p className="mb-4 hidden px-3 pt-2 text-xl font-bold md:block">Expenses</p>
        {PAGES.map((page) => (
          <NavLink key={page.path} to={page.path} end className="nav">{page.title}</NavLink>
        ))}
        <button className="nav hidden text-muted md:mt-auto md:block" onClick={signOut}>Sign out</button>
      </nav>

      <main className="mx-auto w-full max-w-5xl p-4 md:p-6">
        <header className="mb-5 flex items-center gap-3">
          <h1 className="mr-auto text-3xl font-bold">{PAGES.find((page) => page.path === pathname)?.title}</h1>
          {/* The bar at the bottom of a narrow screen has no room for it. */}
          <button className="order-last text-sm text-muted md:hidden" onClick={signOut}>Sign out</button>
          {pathname === "/" && (
            <button className="button" onClick={() => setAdding(true)} aria-keyshortcuts="n">+ Add expense</button>
          )}
        </header>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/scheduled" element={<Schedules />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {adding && <ExpenseDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
