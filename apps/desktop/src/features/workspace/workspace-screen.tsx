import {
  type AssistantAccess,
  type AtlasData,
  type CalendarAccess,
  type FileAccess,
  groupTasks,
  type NotificationAccess,
  toLocalDate,
  useAssistantAccess,
  useAssistantConversation,
  useAutoTrash,
  useCalendarSync,
  useReminders,
  useTasks,
  useTrashCleanup,
  useWorkspaces,
  type Workspace,
} from "@atlas/core";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AssistantPanel } from "@/features/assistant/assistant-panel";
import { QuickCapture } from "@/features/capture/quick-capture";
import { CommandPalette } from "@/features/command/command-palette";
import { DocumentsView } from "@/features/documents/documents-view";
import { ScheduleView } from "@/features/schedule/schedule-view";
import { SettingsView } from "@/features/settings/settings-view";
import { TasksExamsView } from "@/features/tasks/tasks-exams-view";
import { TodayView } from "@/features/today/today-view";
import { useAppearance } from "@/lib/appearance";
import { isCaptureKey, useGlobalCapture } from "@/lib/capture-shortcut";
import { usePreference } from "@/lib/preferences";
import { useNow } from "@/lib/use-now";
import type { Destination } from "./destination";
import { pageForShortcut, SIDEBAR_MODES, Sidebar } from "./sidebar";

export function WorkspaceScreen({
  data,
  assistant,
  files,
  notifications,
  calendars,
}: {
  data: AtlasData;
  assistant?: AssistantAccess;
  files?: FileAccess;
  notifications?: NotificationAccess;
  calendars?: CalendarAccess;
}) {
  const workspaces = useWorkspaces(data);

  if (workspaces.isPending) {
    return null;
  }
  const workspace = workspaces.data?.[0];
  if (!workspace) {
    return (
      <div className="flex h-svh flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-muted-foreground">
          {workspaces.error?.message ?? "Your data could not be loaded."}
        </p>
        <Button variant="outline" onClick={() => workspaces.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <WorkspaceLayout
      data={data}
      assistant={assistant}
      files={files}
      notifications={notifications}
      calendars={calendars}
      workspace={workspace}
    />
  );
}

function WorkspaceLayout({
  data,
  assistant,
  files,
  notifications,
  calendars,
  workspace,
}: {
  data: AtlasData;
  assistant?: AssistantAccess;
  files?: FileAccess;
  notifications?: NotificationAccess;
  calendars?: CalendarAccess;
  workspace: Workspace;
}) {
  // Where the app is, and how many moves it took to get there. The count
  // makes a move to the section already on show start that section afresh.
  const [place, setPlace] = useState<Destination & { visit: number }>({
    page: "home",
    visit: 0,
  });
  const go = useCallback(
    (destination: Destination) =>
      setPlace(({ visit }) => ({ ...destination, visit: visit + 1 })),
    [],
  );
  const { page } = place;
  const [searching, setSearching] = useState(false);
  const [capturing, setCapturing] = useState(false);
  // What quick capture last added, said back for a few seconds.
  const [added, setAdded] = useState<string>();
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(undefined), 5000);
    return () => clearTimeout(timer);
  }, [added]);
  const startCapture = useCallback(() => {
    setSearching(false);
    setCapturing(true);
  }, []);
  useGlobalCapture(startCapture);
  const [appearance, setAppearance] = useAppearance();
  const [sidebar, setSidebar] = usePreference(
    "atlas.sidebar",
    SIDEBAR_MODES,
    "expanded",
  );
  const connection = useAssistantAccess(assistant, data, workspace.id);
  // Kept here, so the conversation lasts while Atlas is closed.
  const conversation = useAssistantConversation(connection.engine);
  const [atlasAi, setAtlasAi] = useState<{ from?: DOMRect }>();
  // Opens Atlas with a request from a screen, such as planning the day.
  function askAtlas(request: string) {
    setAtlasAi({});
    void conversation.send(request);
  }
  useTrashCleanup(data, workspace.id, files);
  useAutoTrash(data, workspace.id);
  useReminders(data, workspace.id, notifications);
  useCalendarSync(data, workspace.id, calendars);
  const tasks = useTasks(data, workspace.id);
  const today = toLocalDate(useNow());
  const due = groupTasks(tasks.data ?? [], today);

  // Command with a number goes to a section, Command-comma opens Settings,
  // and Command-K opens search.
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (isCaptureKey(event)) {
        event.preventDefault();
        startCapture();
        return;
      }
      if (!event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) {
        return;
      }
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearching((open) => !open);
        return;
      }
      if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        setAtlasAi((open) => (open ? open : {}));
        return;
      }
      const target = pageForShortcut(event.key);
      if (target) {
        event.preventDefault();
        go({ page: target });
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [go, startCapture]);

  return (
    <div className="flex h-svh">
      <Sidebar
        page={page}
        onNavigate={(target) => go({ page: target })}
        onSearch={() => setSearching(true)}
        onOpenAssistant={() => setAtlasAi({})}
        mode={sidebar}
        onModeChange={setSidebar}
        dueCount={due.overdue.length + due.today.length}
        hasOverdue={due.overdue.length > 0}
      />

      <div className="relative min-w-0 flex-1">
        {/* Keeps the top of the window draggable, where a title bar would be. */}
        <div
          data-tauri-drag-region
          className="absolute inset-x-0 top-0 z-10 h-8"
        />
        <main className="h-full overflow-y-auto">
          {/* Keyed by visit, so each page settles in as it opens. */}
          <div key={place.visit} className="atlas-enter h-full">
            {page === "home" && (
              <TodayView
                data={data}
                assistantStatus={conversation.status}
                onOpenAssistant={(from) => setAtlasAi({ from })}
                sphereAway={atlasAi !== undefined}
                workspaceId={workspace.id}
                onOpen={(target) => go({ page: target })}
                onOpenTimetable={() =>
                  go({ page: "schedule", scheduleArea: "timetable" })
                }
                onOpenExams={() => go({ page: "tasks", tasksArea: "exams" })}
                onOpenHabits={() => go({ page: "tasks", tasksArea: "habits" })}
                onOpenDocument={(documentId) =>
                  go({ page: "documents", documentId })
                }
                onAskAtlas={conversation.connected ? askAtlas : undefined}
              />
            )}
            {page === "tasks" && (
              <TasksExamsView
                data={data}
                workspaceId={workspace.id}
                initialArea={place.tasksArea}
                initialTaskId={place.taskId}
                initialExamId={place.examId}
                onOpenDocument={(documentId) =>
                  go({ page: "documents", documentId })
                }
              />
            )}
            {page === "schedule" && (
              <ScheduleView
                data={data}
                workspaceId={workspace.id}
                initialArea={place.scheduleArea}
                initialDate={place.date}
                initialEventId={place.eventId}
                onAskAtlas={conversation.connected ? askAtlas : undefined}
                onOpenDocument={(documentId) =>
                  go({ page: "documents", documentId })
                }
              />
            )}
            {page === "documents" && (
              <DocumentsView
                data={data}
                workspaceId={workspace.id}
                initialDocumentId={place.documentId}
                initialJournalDate={place.journalDate}
                files={files}
                onGo={go}
              />
            )}
            {page === "settings" && (
              <SettingsView
                appearance={appearance}
                onAppearanceChange={setAppearance}
                sidebar={sidebar}
                onSidebarChange={setSidebar}
                assistant={connection}
                notifications={notifications}
                data={data}
                workspaceId={workspace.id}
                calendars={calendars}
              />
            )}
          </div>
        </main>
      </div>

      <AssistantPanel
        open={atlasAi !== undefined}
        onOpenChange={(open) => !open && setAtlasAi(undefined)}
        conversation={conversation}
        origin={atlasAi?.from}
        onOpenSettings={() => go({ page: "settings" })}
      />

      <CommandPalette
        data={data}
        workspaceId={workspace.id}
        open={searching}
        onOpenChange={setSearching}
        onGo={go}
        onCapture={startCapture}
      />

      <QuickCapture
        data={data}
        workspaceId={workspace.id}
        open={capturing}
        onOpenChange={setCapturing}
        onAdded={setAdded}
      />
      {added && (
        <p
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-card"
        >
          {added}
        </p>
      )}
    </div>
  );
}
