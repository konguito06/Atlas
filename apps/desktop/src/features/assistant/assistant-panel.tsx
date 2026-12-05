import {
  ASSISTANT_MESSAGE_MAX_LENGTH,
  type AssistantEngine,
  type AssistantStatus,
  type MadeChange,
  useAssistantConversation,
} from "@atlas/core";
import { ArrowUp, Check, Mic, SquarePen, Undo2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AtlasSphere } from "./atlas-sphere";

const STATUS_TEXT: Record<AssistantStatus, string> = {
  idle: "Ask about your tasks, schedule and documents.",
  listening: "Listening…",
  thinking: "Thinking…",
  responding: "Answering…",
};

/** Questions offered before anything has been asked. */
const SUGGESTIONS = [
  "What do I have tomorrow?",
  "When is my next exam?",
  "What am I forgetting?",
  "Help me plan this week",
];

interface AssistantPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What answers. Left out while no assistant is connected. */
  engine?: AssistantEngine;
  /** Goes to where the assistant is connected. */
  onOpenSettings: () => void;
}

/**
 * The conversation with the assistant. With no engine it says so and takes
 * no messages; it never answers by itself.
 */
export function AssistantPanel({
  open,
  onOpenChange,
  engine,
  onOpenSettings,
}: AssistantPanelProps) {
  // Kept here, outside the dialog, so closing it does not end the conversation.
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
  } = useAssistantConversation(engine);
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const busy = status !== "idle";

  // Keep the newest words in view as they arrive.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages, error, approval, changes]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy) return;
    void send(draft);
    setDraft("");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(38rem,calc(100svh-4rem))] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="flex-row items-center gap-3 border-b border-border px-5 py-4">
          <AtlasSphere status={status} size={40} />
          <div className="grid gap-1">
            <DialogTitle>ATLAS</DialogTitle>
            <DialogDescription role="status" className="text-xs">
              {!connected
                ? "Not connected yet."
                : approval
                  ? "Waiting for your answer."
                  : status === "thinking" && activity
                    ? `${activity}…`
                    : STATUS_TEXT[status]}
            </DialogDescription>
          </div>
          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              // Clear of the close button in the corner.
              className="mr-8 ml-auto text-muted-foreground"
              disabled={busy}
              onClick={reset}
            >
              <SquarePen data-icon="inline-start" />
              New conversation
            </Button>
          )}
        </DialogHeader>

        <div
          role="log"
          aria-label="Conversation"
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
        >
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                {connected
                  ? "Ask what is on tomorrow, when your next exam is, or to add a task. It looks things up in your workspace, and asks before it changes anything."
                  : "The assistant is not connected. It uses OpenAI with your own API key, which you add in Settings."}
              </p>
              {connected && (
                <ul aria-label="Suggestions" className="mt-1 grid gap-1.5">
                  {SUGGESTIONS.map((question) => (
                    <li key={question}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full font-normal"
                        onClick={() => void send(question)}
                      >
                        {question}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {!connected && (
                <Button
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenSettings();
                  }}
                >
                  Open Settings
                </Button>
              )}
            </div>
          )}
          <ol aria-label="Messages" className="grid gap-4">
            {messages.flatMap((message) => [
              <li
                key={message.id}
                className={cn(
                  "max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap",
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
            <fieldset className="mt-4 rounded-xl border border-border bg-background/60 p-3.5">
              <legend className="sr-only">Approval</legend>
              <p className="text-xs text-muted-foreground">
                ATLAS wants to make a change
              </p>
              <p className="mt-1 text-sm font-medium">{approval.summary}</p>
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

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-border px-4 py-3"
        >
          {/* Voice comes later; the control is in place and switched off. */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled
            aria-label="Speak to ATLAS (voice is not available yet)"
          >
            <Mic />
          </Button>
          <Input
            aria-label="Message ATLAS"
            value={draft}
            disabled={!connected}
            maxLength={ASSISTANT_MESSAGE_MAX_LENGTH}
            placeholder={connected ? "Ask ATLAS" : "Not connected yet"}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={!connected || busy || !draft.trim()}
          >
            <ArrowUp />
          </Button>
        </form>
      </DialogContent>
    </Dialog>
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
