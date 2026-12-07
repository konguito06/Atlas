import {
  ASSISTANT_MESSAGE_MAX_LENGTH,
  type AssistantStatus,
  type MadeChange,
  type useAssistantConversation,
} from "@atlas/core";
import {
  ArrowUp,
  CalendarRange,
  Check,
  FileText,
  GraduationCap,
  ListPlus,
  type LucideIcon,
  Mic,
  Sparkles,
  SquarePen,
  Undo2,
  X,
} from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AtlasSphere } from "./atlas-sphere";

export type Conversation = ReturnType<typeof useAssistantConversation>;

const STATUS_TEXT: Record<AssistantStatus, string> = {
  idle: "Your personal assistant, with your data.",
  listening: "Listening…",
  thinking: "Thinking…",
  responding: "Answering…",
};

/** Questions offered before anything has been asked. */
const SUGGESTIONS: Array<{ text: string; icon: LucideIcon }> = [
  { text: "Plan my week", icon: CalendarRange },
  { text: "What should I study today?", icon: GraduationCap },
  { text: "Summarize my documents", icon: FileText },
  { text: "Show upcoming deadlines", icon: Check },
  { text: "Create a task", icon: ListPlus },
];

/**
 * The drawing the sphere is made in, and the timing of Atlas opening and
 * closing (docs/design/research.md). Opening: the sphere switches on where
 * it is (ACTIVATE_MS), then travels to the centre and grows as the space
 * opens out of it (OPEN_MS), coming apart into orbits halfway. Closing: the
 * orbits collapse inwards (GATHER_MS), then the sphere travels home as the
 * space closes back into it (RETURN_MS).
 */
const STAGE = 360;
const ACTIVATE_MS = 170;
const OPEN_MS = 900;
const GATHER_MS = 300;
const RETURN_MS = 620;

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface AssistantPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The conversation, kept by the workspace so closing does not end it. */
  conversation: Conversation;
  /** Where the sphere was when it was clicked, so it grows from there. */
  origin?: DOMRect;
  /** Goes to where the assistant is connected. */
  onOpenSettings: () => void;
}

/**
 * Atlas: the assistant, filling the window. The sphere grows out of
 * where it was clicked and comes apart into orbits; closing reverses it.
 * With no engine it says so and takes no messages; it never answers by
 * itself.
 */
export function AssistantPanel({
  open,
  onOpenChange,
  conversation,
  origin,
  onOpenSettings,
}: AssistantPanelProps) {
  // Mounted while open, and for the moment it takes to close.
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (open) {
      setShown(true);
      setClosing(false);
    }
  }, [open]);

  function close() {
    if (closing) return;
    if (reducedMotion() || typeof window.matchMedia !== "function") {
      setShown(false);
      onOpenChange(false);
      return;
    }
    setClosing(true);
    setSettled(false);
    window.setTimeout(() => {
      setShown(false);
      setClosing(false);
      onOpenChange(false);
    }, GATHER_MS + RETURN_MS);
  }

  if (!shown) return null;
  return createPortal(
    <AtlasAiMode
      conversation={conversation}
      origin={origin}
      closing={closing}
      settled={settled}
      onSettled={() => setSettled(true)}
      onClose={close}
      onOpenSettings={() => {
        close();
        onOpenSettings();
      }}
    />,
    document.body,
  );
}

function AtlasAiMode({
  conversation,
  origin,
  closing,
  settled,
  onSettled,
  onClose,
  onOpenSettings,
}: {
  conversation: Conversation;
  origin?: DOMRect;
  closing: boolean;
  settled: boolean;
  onSettled: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const {
    messages,
    changes,
    status,
    error,
    approval,
    activity,
    send,
    undoChange,
    reset,
    connected,
  } = conversation;
  const [draft, setDraft] = useState("");
  const [entered, setEntered] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = status !== "idle";
  const talking = messages.length > 0;

  // The rest of the window is out of reach while this is open.
  useEffect(() => {
    const others = [...document.body.children].filter(
      (element) => !element.hasAttribute("data-atlas-ai"),
    );
    for (const element of others) element.setAttribute("inert", "");
    return () => {
      for (const element of others) element.removeAttribute("inert");
    };
  }, []);

  // Grow from where the sphere was: start there, then move to the centre.
  const [from, setFrom] = useState<string>();
  // The centre of the sphere on Home, where the space opens from.
  const [seed, setSeed] = useState<{ x: number; y: number }>();
  const [burst, setBurst] = useState(false);
  // Closing: the orbits gather first, then the sphere goes home.
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => setReturning(true), GATHER_MS);
    return () => window.clearTimeout(timer);
  }, [closing]);

  // The workspace behind recedes a little while Atlas is open.
  useEffect(() => {
    const root = document.getElementById("root");
    if (!root || reducedMotion()) return;
    root.dataset.atlas = closing ? "closing" : "open";
    return () => {
      delete root.dataset.atlas;
    };
  }, [closing]);
  // How large the sphere is drawn before it has grown: the small sphere's
  // size when it grows out of one, a seed otherwise.
  const [startGrow, setStartGrow] = useState(0.2);
  const settle = useRef(onSettled);
  settle.current = onSettled;
  useLayoutEffect(() => {
    // The stage is scaled about its centre, so its centre is where it is
    // laid out whatever the scale; the sphere on Home is drawn the same way,
    // so matching the two drawings' sizes matches the spheres.
    const box = stage.current?.getBoundingClientRect();
    if (origin && box && box.width > 0 && !reducedMotion()) {
      // Drawn at the small sphere's size, so it starts as that sphere.
      setStartGrow(origin.width / STAGE);
      const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
      const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
      setFrom(`translate(${dx}px, ${dy}px)`);
      setSeed({
        x: origin.left + origin.width / 2,
        y: origin.top + origin.height / 2,
      });
    }
    // It switches on where it is, a beat, before it moves.
    const delay = origin && !reducedMotion() ? ACTIVATE_MS : 0;
    const enter = window.setTimeout(
      () => requestAnimationFrame(() => setEntered(true)),
      delay,
    );
    // It comes apart once it has nearly grown to its place.
    const burst = window.setTimeout(
      () => setBurst(true),
      delay + OPEN_MS * 0.45,
    );
    const timer = window.setTimeout(() => settle.current(), delay + OPEN_MS);
    return () => {
      window.clearTimeout(enter);
      window.clearTimeout(burst);
      window.clearTimeout(timer);
    };
  }, [origin]);

  useEffect(() => {
    if (settled) field.current?.focus();
  }, [settled]);

  // The field grows with what is typed, up to a few lines.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || draft === undefined) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [draft]);

  // Keep the newest words in view as they arrive.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages, error, approval, changes]);

  function handleKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy) return;
    void send(draft);
    setDraft("");
  }

  // The sphere is at home before it has entered and once it is returning;
  // the space and the words go as soon as closing starts.
  const away = returning || !entered;
  const hidden = closing || !entered;
  // The space opens as a circle out of the sphere, and closes back into it.
  const reveal = seed ? `${seed.x}px ${seed.y}px` : "50% 50%";
  const statusText = !connected
    ? "Not connected yet."
    : approval
      ? "Waiting for your answer."
      : status === "thinking" && activity
        ? `${activity}…`
        : STATUS_TEXT[status];

  return (
    <div
      data-atlas-ai=""
      role="dialog"
      aria-modal="true"
      aria-label="Atlas"
      onKeyDown={handleKey}
      className="fixed inset-0 z-50 flex flex-col"
    >
      {/* The workspace fades behind; the sphere itself stays in sight. */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 -z-10 bg-background/92 backdrop-blur-2xl transition-[opacity,clip-path] motion-reduce:transition-none",
          hidden ? "opacity-0" : "opacity-100",
        )}
        style={{
          clipPath: hidden
            ? `circle(${seed ? 40 : 0}px at ${reveal})`
            : `circle(150% at ${reveal})`,
          transitionDuration: hidden
            ? `${GATHER_MS + RETURN_MS}ms`
            : `${OPEN_MS + 200}ms`,
          transitionTimingFunction: hidden
            ? "cubic-bezier(0.55, 0, 0.45, 1)"
            : "cubic-bezier(0.2, 0.8, 0.2, 1)",
        }}
      />
      <div
        data-tauri-drag-region
        className="flex h-14 shrink-0 items-center justify-end gap-1 px-5"
      >
        <div>
          {talking && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              disabled={busy}
              onClick={reset}
            >
              <SquarePen data-icon="inline-start" />
              New conversation
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close"
          className="text-muted-foreground"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>

      <div
        className={cn(
          "mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-6 pb-6",
          !talking && "justify-center",
        )}
      >
        <div
          className={cn(
            "flex shrink-0 justify-center transition-[height,margin] duration-500 ease-atlas motion-reduce:transition-none",
            talking ? "-mt-6 h-36" : "h-[19rem]",
          )}
        >
          <div
            ref={stage}
            className="transition-transform ease-atlas motion-reduce:transition-none"
            style={{
              width: STAGE,
              height: STAGE,
              marginTop: -(STAGE - (talking ? 144 : 304)) / 2,
              // Placed at the corner at once, then grown to the centre: only
              // the growing is animated. Going home it speeds up into the
              // corner, then lands.
              transitionDuration: !entered
                ? "0ms"
                : returning
                  ? `${RETURN_MS}ms`
                  : `${OPEN_MS}ms`,
              transitionTimingFunction: returning
                ? "cubic-bezier(0.6, 0, 0.25, 1)"
                : "cubic-bezier(0.2, 0.8, 0.2, 1)",
              transform: away && from ? from : talking ? "scale(0.46)" : "none",
            }}
          >
            <AtlasSphere
              status={status}
              size={STAGE}
              open={burst && !closing ? 1 : 0}
              grow={away ? startGrow : 1}
              pulse={1}
            />
          </div>
        </div>

        <div
          className={cn(
            "text-center transition-[opacity,transform] duration-500 ease-atlas motion-reduce:transition-none",
            hidden
              ? "translate-y-2 opacity-0 duration-200"
              : "opacity-100 delay-300",
          )}
        >
          <h2
            className={cn(
              "font-heading tracking-tight",
              talking ? "text-xl" : "text-4xl",
            )}
          >
            Atlas
          </h2>
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {statusText}
          </p>
        </div>

        {talking && (
          <div
            role="log"
            aria-label="Conversation"
            className="mt-6 min-h-0 flex-1 overflow-y-auto"
          >
            <ol aria-label="Messages" className="grid gap-4 pb-2">
              {messages.flatMap((message) => [
                <li
                  key={message.id}
                  className={cn(
                    "atlas-enter max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap",
                    message.role === "user"
                      ? "justify-self-end rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-accent-foreground"
                      : "justify-self-start",
                  )}
                >
                  <span className="sr-only">
                    {message.role === "user" ? "You: " : "ATLAS: "}
                  </span>
                  {message.text}
                </li>,
                ...changes
                  .filter((change) => change.afterMessageId === message.id)
                  .map((change) => (
                    <ChangeLine
                      key={change.id}
                      change={change}
                      busy={busy}
                      onUndo={() => void undoChange(change.id)}
                    />
                  )),
              ])}
            </ol>
            {error && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {error}
              </p>
            )}
            {approval && (
              <fieldset className="atlas-enter mt-4 rounded-xl border border-border bg-card p-3.5 shadow-card">
                <legend className="sr-only">Approval</legend>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-signal"
                  />
                  ATLAS wants to make a change
                </p>
                <p className="mt-1 text-sm font-medium whitespace-pre-line">
                  {approval.summary}
                </p>
                <div className="mt-3 flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => approval.answer(false)}
                  >
                    Don't allow
                  </Button>
                  <Button size="sm" onClick={() => approval.answer(true)}>
                    Allow
                  </Button>
                </div>
              </fieldset>
            )}
            <div ref={end} />
          </div>
        )}
        {!talking && error && (
          <p role="alert" className="mt-4 text-center text-sm text-destructive">
            {error}
          </p>
        )}

        <div
          className={cn(
            "transition-[opacity,transform] duration-500 ease-atlas motion-reduce:transition-none",
            !hidden && "delay-[400ms]",
            talking ? "mt-4" : "mt-8",
            hidden ? "translate-y-3 opacity-0 duration-200" : "opacity-100",
          )}
        >
          <form onSubmit={handleSubmit} className="group relative">
            {/* A soft glacier light around the field while it is in use. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-3 rounded-[2rem] bg-[radial-gradient(60%_80%_at_50%_50%,rgb(var(--sphere-glow)/0.18),transparent)] opacity-0 blur-md transition-opacity duration-500 group-focus-within:opacity-100 motion-reduce:transition-none"
            />
            <div className="relative flex items-end gap-2 rounded-[1.35rem] border border-border bg-card p-2 shadow-card transition-[border-color,box-shadow] duration-300 group-focus-within:border-ring/50">
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-signal"
              >
                <Sparkles strokeWidth={1.75} className="size-4" />
              </span>
              <textarea
                ref={field}
                aria-label="Message ATLAS"
                rows={1}
                value={draft}
                disabled={!connected}
                maxLength={ASSISTANT_MESSAGE_MAX_LENGTH}
                placeholder={
                  connected ? "Ask Atlas anything…" : "Not connected yet"
                }
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  // Enter sends; Shift-Enter starts a new line.
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                className="max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-1.5 text-[0.95rem] leading-6 outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
              />
              {/* Voice comes later; the control is in place and switched off. */}
              <button
                type="button"
                disabled
                aria-label="Speak to ATLAS (voice is not available yet)"
                className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground disabled:opacity-50"
              >
                <Mic className="size-4" strokeWidth={1.75} />
              </button>
              <button
                type="submit"
                aria-label="Send"
                disabled={!connected || busy || !draft.trim()}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-[background-color,transform,opacity] duration-200 hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 disabled:bg-foreground/8 disabled:text-muted-foreground motion-reduce:transition-none"
              >
                <ArrowUp className="size-4" strokeWidth={2.25} />
              </button>
            </div>
          </form>
          {connected && (
            <p className="mt-2.5 text-center text-xs text-muted-foreground/80">
              Atlas looks things up in your workspace and asks before it changes
              anything. <kbd className="font-sans">↩</kbd> to send,{" "}
              <kbd className="font-sans">⇧↩</kbd> for a new line.
            </p>
          )}

          {!talking && connected && (
            <ul
              aria-label="Suggestions"
              className="mt-4 flex flex-wrap justify-center gap-2"
            >
              {SUGGESTIONS.map(({ text, icon: Icon }) => (
                <li key={text}>
                  <button
                    type="button"
                    onClick={() => void send(text)}
                    className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-[0.8rem] text-foreground/80 outline-none transition-colors duration-150 hover:bg-surface hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Icon
                      aria-hidden="true"
                      strokeWidth={1.75}
                      className="size-3.5 text-muted-foreground"
                    />
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!connected && (
            <div className="mt-5 grid justify-items-center gap-3 text-center">
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                The assistant is not connected. It uses Google Gemini with your
                own API key, which you add in Settings.
              </p>
              <Button variant="outline" onClick={onOpenSettings}>
                Open Settings
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A change the assistant made, with the way to take it back. */
function ChangeLine({
  change,
  busy,
  onUndo,
}: {
  change: MadeChange;
  busy: boolean;
  onUndo: () => void;
}) {
  const undone = change.state === "undone";
  return (
    <li className="flex max-w-[85%] items-start gap-2 justify-self-start text-xs text-muted-foreground">
      {undone ? (
        <Undo2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      ) : (
        <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      )}
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="sr-only">{undone ? "Undone: " : "Changed: "}</span>
        <span className={cn(undone && "line-through")}>{change.summary}</span>
      </p>
      {undone ? (
        <span className="shrink-0">Undone</span>
      ) : (
        change.undo && (
          <Button
            variant="ghost"
            size="xs"
            className="-my-1 shrink-0 text-muted-foreground"
            disabled={busy || change.state === "undoing"}
            aria-label={`Undo: ${change.summary}`}
            onClick={onUndo}
          >
            {change.state === "undoing" ? "Undoing…" : "Undo"}
          </Button>
        )
      )}
    </li>
  );
}
