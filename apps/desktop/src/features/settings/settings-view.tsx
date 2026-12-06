import type {
  AssistantConnection,
  AtlasData,
  CalendarAccess,
  NotificationAccess,
} from "@atlas/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Monitor, Moon, Sun } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ReminderSelect } from "@/features/schedule/reminder-field";
import type { SidebarMode } from "@/features/workspace/sidebar";
import type { Appearance } from "@/lib/appearance";
import { useReminderDefault } from "@/lib/reminder-defaults";
import { CalendarSettings } from "./calendar-settings";

interface SettingsViewProps {
  appearance: Appearance;
  onAppearanceChange: (appearance: Appearance) => void;
  sidebar: SidebarMode;
  onSidebarChange: (mode: SidebarMode) => void;
  assistant: AssistantConnection;
  /** Notifications on this device; left out where there are none. */
  notifications?: NotificationAccess;
  data: AtlasData;
  workspaceId: string;
  /** Downloads outside calendars; left out where there are none. */
  calendars?: CalendarAccess;
}

/** How ATLAS looks on this Mac. Every change applies at once. */
export function SettingsView({
  appearance,
  onAppearanceChange,
  sidebar,
  onSidebarChange,
  assistant,
  notifications,
  data,
  workspaceId,
  calendars,
}: SettingsViewProps) {
  return (
    <section className="mx-auto w-full max-w-3xl px-12 pt-14 pb-16">
      <h1 className="font-heading text-4xl tracking-tight">Settings</h1>

      <div className="mt-10 divide-y divide-border border-y border-border">
        <Setting
          title="Appearance"
          text="System follows the light or dark setting of this Mac."
        >
          <SegmentedControl
            label="Appearance"
            value={appearance}
            onChange={onAppearanceChange}
            options={[
              { value: "system", label: "System", icon: Monitor },
              { value: "light", label: "Light", icon: Sun },
              { value: "dark", label: "Dark", icon: Moon },
            ]}
          />
        </Setting>

        <Setting
          title="Sidebar"
          text="Compact shows icons only and leaves more room for the page."
        >
          <SegmentedControl
            label="Sidebar"
            value={sidebar}
            onChange={onSidebarChange}
            options={[
              { value: "expanded", label: "Expanded" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </Setting>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        These settings are kept on this Mac.
      </p>

      {calendars && (
        <CalendarSettings
          data={data}
          workspaceId={workspaceId}
          access={calendars}
        />
      )}

      {notifications && <ReminderSettings notifications={notifications} />}

      {assistant.available && <AssistantSettings assistant={assistant} />}
    </section>
  );
}

function Setting({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-5">
      <div className="min-w-0">
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** Reminders: whether notifications are allowed, and the defaults. */
function ReminderSettings({
  notifications,
}: {
  notifications: NotificationAccess;
}) {
  const queryClient = useQueryClient();
  const permission = useQuery({
    queryKey: ["notification-permission"],
    queryFn: () => notifications.permission(),
  });
  const [eventDefault, setEventDefault] = useReminderDefault("event");
  const [examDefault, setExamDefault] = useReminderDefault("exam");
  const [asked, setAsked] = useState<string>();

  async function allow() {
    const answer = await notifications.request();
    queryClient.setQueryData(["notification-permission"], answer);
    setAsked(
      answer === "granted"
        ? undefined
        : "Notifications are off for ATLAS. Turn them on in System Settings, under Notifications.",
    );
  }

  return (
    <section aria-label="Reminders" className="mt-12">
      <h2 className="font-heading text-xl">Reminders</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        ATLAS reminds you of events, tasks and exams with a notification, while
        it is open. Reminders missed in the last hour come when it opens.
      </p>
      <div className="mt-6 divide-y divide-border border-y border-border">
        <Setting
          title="Notifications"
          text={
            permission.data === "granted"
              ? "Allowed. Reminders appear in Notification Centre."
              : "Not allowed yet. Reminders need notifications."
          }
        >
          {permission.data !== "granted" && (
            <Button variant="outline" onClick={() => void allow()}>
              Allow notifications
            </Button>
          )}
        </Setting>
        <Setting
          title="New events"
          text="The reminder a new event starts with."
        >
          <div className="w-48">
            <ReminderSelect
              label="Reminder for new events"
              value={eventDefault}
              onChange={setEventDefault}
            />
          </div>
        </Setting>
        <Setting title="New exams" text="The reminder a new exam starts with.">
          <div className="w-48">
            <ReminderSelect
              label="Reminder for new exams"
              value={examDefault}
              onChange={setExamDefault}
            />
          </div>
        </Setting>
      </div>
      {asked && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {asked}
        </p>
      )}
    </section>
  );
}

/** Connecting the assistant: saving or removing the OpenAI key. */
function AssistantSettings({ assistant }: { assistant: AssistantConnection }) {
  const [key, setKey] = useState("");
  const error =
    assistant.saveKey.error ?? assistant.removeKey.error ?? assistant.error;

  function handleSave(event: FormEvent) {
    event.preventDefault();
    assistant.saveKey.mutate(key, { onSuccess: () => setKey("") });
  }

  return (
    <section aria-label="Assistant" className="mt-12">
      <h2 className="font-heading text-xl">Assistant</h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
        The assistant uses Google Gemini with your own API key, which you get
        free at aistudio.google.com. The free tier has daily limits, and Google
        may use what is sent on it to improve its products. What you ask, and
        the tasks, schedule and document text needed to answer it, are sent to
        Google.
      </p>

      <div className="mt-5 border-y border-border py-5">
        {assistant.hasKey ? (
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
            <div>
              <p className="text-sm font-medium">A key is saved</p>
              <p className="mt-1 text-sm text-muted-foreground">
                It is kept in this Mac's keychain and cannot be shown again.
              </p>
            </div>
            <Button
              variant="outline"
              disabled={assistant.removeKey.isPending}
              onClick={() => assistant.removeKey.mutate()}
            >
              Remove key
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="grid gap-2">
            <label htmlFor="gemini-key" className="text-sm font-medium">
              Gemini API key
            </label>
            <div className="flex gap-2">
              <Input
                id="gemini-key"
                type="password"
                value={key}
                autoComplete="off"
                spellCheck={false}
                placeholder="AIza…"
                onChange={(event) => setKey(event.target.value)}
              />
              <Button
                type="submit"
                disabled={!key.trim() || assistant.saveKey.isPending}
              >
                Save key
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              It is kept in this Mac's keychain, not in ATLAS's own files.
            </p>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error.message}
          </p>
        )}
      </div>
    </section>
  );
}
