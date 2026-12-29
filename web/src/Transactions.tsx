import { useState } from "react";
import { History } from "./History.tsx";
import { QuickAdd } from "./QuickAdd.tsx";

export function Transactions() {
  const [shown, setShown] = useState(false);

  return (
    <>
      <QuickAdd />
      <div className="my-5 text-center">
        <button className="pill" aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? "Hide history" : "Show history"}
        </button>
      </div>
      {shown && (
        <div className="mx-auto max-w-2xl">
          <History />
        </div>
      )}
    </>
  );
}
