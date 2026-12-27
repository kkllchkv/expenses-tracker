import { useEffect, useRef, type ReactNode } from "react";

// A native modal dialog: focus is kept inside and Escape closes it.
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="card dialog" aria-label={title} onClose={onClose}>
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      {children}
    </dialog>
  );
}

export function Confirm(props: { title: string; message: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <p className="mb-6 text-muted">{props.message}</p>
      <div className="flex justify-end gap-3">
        <button className="pill" onClick={props.onClose}>Cancel</button>
        <button className="button bg-danger" onClick={props.onConfirm}>Delete</button>
      </div>
    </Dialog>
  );
}
