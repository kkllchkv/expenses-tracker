import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { Account } from "./Account.tsx";
import { api, setUnauthorizedHandler, token } from "./api.ts";
import { Budgets } from "./Budgets.tsx";
import { Categories } from "./Categories.tsx";
import { ExpenseDialog } from "./ExpenseDialog.tsx";
import { Home } from "./Home.tsx";
import { Schedules } from "./Schedules.tsx";
import { SignIn } from "./SignIn.tsx";
import { Transactions } from "./Transactions.tsx";

const icons: Record<string, string> = {
  Home: "M3 10 12 3l9 7v10h-6v-7H9v7H3z",
  Transactions: "M3 7h17l-4-4m5 14H4l4 4",
  Scheduled: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5h3",
  Budgets: "M20 8V5H6a3 3 0 0 0-3 3v10a2 2 0 0 0 2 2h15V9H5M21 12h-6v5h6z",
  Categories: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  Account: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0",
};

function NavIcon({ title }: { title: string }) {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[title]} />
    </svg>
  );
}

const PAGES = [
  { path: "/", title: "Home" },
  { path: "/transactions", title: "Transactions" },
  { path: "/scheduled", title: "Scheduled" },
  { path: "/budgets", title: "Budgets" },
  { path: "/categories", title: "Categories" },
];

const ACCOUNT = { path: "/account", title: "Account" };

export function App() {
  const client = useQueryClient();
  const [signedIn, setSignedIn] = useState(() => Boolean(token.get()));
  const [adding, setAdding] = useState(false);
  const { pathname } = useLocation();

  const signOut = () => {
    // The session ends on the server too. Without a connection it expires by itself.
    if (token.get()) api.logout().catch(() => {});
    leave();
  };
  const leave = () => {
    token.clear();
    client.clear();
    setAdding(false);
    setSignedIn(false);
  };
  useEffect(() => setUnauthorizedHandler(leave), []);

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
      <nav className="fixed inset-x-2 bottom-2 z-10 flex gap-1 bg-panel p-2 md:sticky md:top-2 md:m-2 md:h-[calc(100vh-1rem)] md:w-60 md:flex-col md:p-3">
        <p className="brand mb-4 hidden px-3 pt-2 text-xl font-bold md:block">Expenses</p>
        {PAGES.map((page) => (
          <NavLink key={page.path} to={page.path} end className="nav"><NavIcon title={page.title} />{page.title}</NavLink>
        ))}
        <NavLink to={ACCOUNT.path} className="nav hidden text-muted md:mt-auto md:flex"><NavIcon title={ACCOUNT.title} />{ACCOUNT.title}</NavLink>
      </nav>

      <main className="mx-auto w-full max-w-5xl p-4 md:p-6">
        <header className="mb-5 flex items-center gap-3">
          <h1 className="mr-auto text-3xl font-bold">{[...PAGES, ACCOUNT].find((page) => page.path === pathname)?.title}</h1>
          {/* The bar at the bottom of a narrow screen has no room for it. */}
          <NavLink to={ACCOUNT.path} className="order-last text-sm text-muted md:hidden">{ACCOUNT.title}</NavLink>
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
          <Route path={ACCOUNT.path} element={<Account onSignOut={signOut} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      {adding && <ExpenseDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
