import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";

interface SegmentedControlProps<Value extends string> {
  /** Names the group for screen readers. */
  label: string;
  value: Value;
  options: ReadonlyArray<{ value: Value; label: string; icon?: LucideIcon }>;
  onChange: (value: Value) => void;
  className?: string;
}

/**
 * A row of choices where exactly one is on, like a Mac segmented control.
 * The raised thumb slides to the chosen option, so the change reads as one
 * movement rather than a jump.
 */
function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: SegmentedControlProps<Value>) {
  const name = useId();
  const group = useRef<HTMLFieldSetElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number }>();
  // The first placement is not animated: the thumb is simply there.
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const chosen = group.current?.querySelector<HTMLElement>(
      "label[data-checked]",
    );
    if (!chosen) return;
    setThumb({ left: chosen.offsetLeft, width: chosen.offsetWidth });
  }, [value, options]);

  useLayoutEffect(() => {
    if (thumb && !ready) {
      const frame = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(frame);
    }
  }, [thumb, ready]);

  return (
    <fieldset
      ref={group}
      data-slot="segmented-control"
      className={cn(
        "relative inline-flex rounded-lg bg-foreground/8 p-0.5 text-sm",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      {thumb && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-md bg-card shadow-sm ring-1 ring-foreground/5",
            ready &&
              "transition-[translate,width] duration-(--motion-base) ease-spring motion-reduce:transition-none",
          )}
          style={{ translate: `${thumb.left}px 0`, width: thumb.width }}
        />
      )}
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <label
          key={option}
          data-checked={option === value ? "" : undefined}
          className={cn(
            "relative flex h-7 items-center gap-1.5 rounded-md px-3 text-muted-foreground transition-colors duration-(--motion-fast) select-none hover:text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
            option === value && "font-medium text-foreground",
            // Before the thumb is measured, the chosen option carries it.
            option === value && !thumb && "bg-card shadow-sm",
          )}
        >
          <input
            type="radio"
            name={name}
            value={option}
            checked={option === value}
            onChange={() => onChange(option)}
            className="sr-only"
          />
          {Icon && <Icon aria-hidden="true" className="size-3.5" />}
          {text}
        </label>
      ))}
    </fieldset>
  );
}

export { SegmentedControl };
