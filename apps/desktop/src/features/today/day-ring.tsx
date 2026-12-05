const SIZE = 104;
const STROKE = 6;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that fills as a share of something is done. */
export function DayRing({
  fraction,
  hasEntries,
  label = "of this week's tasks",
}: {
  /** 0 to 1. */
  fraction: number;
  /** False when there is nothing to count; the ring then stays empty. */
  hasEntries: boolean;
  /** What the share is of, read after the percentage. */
  label?: string;
}) {
  const percent = Math.round(fraction * 100);
  const spoken = hasEntries
    ? `${percent}% ${label} done`
    : `Nothing to count ${label.replace(/^of /, "in ")}`;

  return (
    <div
      role="img"
      aria-label={spoken}
      className="relative shrink-0"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg
        aria-hidden="true"
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="-rotate-90"
      >
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-foreground/8"
        />
        {hasEntries && (
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
            className="stroke-primary transition-[stroke-dashoffset] duration-700 ease-atlas motion-reduce:transition-none"
          />
        )}
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-0 flex flex-col items-center justify-center"
      >
        <span className="font-heading text-2xl tabular-nums">
          {hasEntries ? `${percent}%` : "—"}
        </span>
        <span className="text-[0.7rem] text-muted-foreground">done</span>
      </div>
    </div>
  );
}
