import { useLayoutEffect, useRef, useState, type ComponentProps, type Ref } from "react";
import { groupAmount, typeAmount } from "./logic.ts";

interface Props extends Omit<ComponentProps<"input">, "value" | "onChange" | "ref"> {
  ref: Ref<HTMLInputElement>;
  // Without spaces: they are on the screen only.
  value: string;
  onChange: (amount: string) => void;
}

// The large amount field: digits in groups of three, as wide as its text.
export function AmountInput({ ref, value, onChange, ...input }: Props) {
  const text = groupAmount(value);
  const field = useRef<HTMLInputElement>(null);
  // A new object after every change, so the cursor is put back even when the amount is the same.
  const [cursor, setCursor] = useState<{ at: number } | null>(null);
  useLayoutEffect(() => {
    if (cursor) field.current?.setSelectionRange(cursor.at, cursor.at);
  }, [cursor]);

  return (
    <span className="inline-grid min-w-0 overflow-hidden">
      {/* Gives the width. The unit "ch" is not used: some browsers measure it by another font. */}
      <span className="invisible col-start-1 row-start-1 pr-[0.5em] whitespace-pre" aria-hidden="true">{text || "0"}</span>
      <input
        {...input}
        ref={(element) => {
          field.current = element;
          if (typeof ref === "function") ref(element);
          else if (ref) ref.current = element;
        }}
        className="col-start-1 row-start-1 w-full min-w-0 bg-transparent outline-none placeholder:text-muted"
        size={1}
        value={text}
        onChange={({ target, nativeEvent }) => {
          const forward = (nativeEvent as InputEvent).inputType === "deleteContentForward";
          const typed = typeAmount(value, target.value, target.selectionStart ?? target.value.length, forward);
          onChange(typed.amount);
          setCursor({ at: typed.caret });
        }}
      />
    </span>
  );
}
