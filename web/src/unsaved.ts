import { useSyncExternalStore } from "react";
import { token } from "./api.ts";
import { readStoredList, storeList, type CheckedExpense } from "./logic.ts";

// The list of REQ-UI-012. It lives outside the components, so it survives other pages and a reload.
const KEY = "expenses-unsaved";
const listeners = new Set<() => void>();
let session: string | null = null;
let list: CheckedExpense[] = [];

function read(): CheckedExpense[] {
  const current = token.get();
  if (current !== session) {
    session = current;
    list = readStoredList(sessionStorage.getItem(KEY), session);
  }
  return list;
}

export const unsaved = {
  read,
  write(next: CheckedExpense[]) {
    read();
    list = next;
    if (session && next.length) sessionStorage.setItem(KEY, storeList(next, session));
    else sessionStorage.removeItem(KEY);
    listeners.forEach((listener) => listener());
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useUnsaved = () => useSyncExternalStore(subscribe, read);
