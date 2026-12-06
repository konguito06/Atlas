import type {
  AssistantAccess,
  AtlasData,
  CalendarAccess,
  FileAccess,
  NotificationAccess,
} from "@atlas/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { WorkspaceScreen } from "@/features/workspace/workspace-screen";

interface AppProps {
  data: AtlasData;
  /** How the assistant is reached. Leave out for an app without one. */
  assistant?: AssistantAccess;
  /** Imported files. Leave out for an app that cannot import any. */
  files?: FileAccess;
  /** Notifications for reminders. Leave out for an app without them. */
  notifications?: NotificationAccess;
  /** Downloads outside calendars. Leave out for an app without them. */
  calendars?: CalendarAccess;
  /** Tests pass their own, with retries off. */
  queryClient?: QueryClient;
}

export function App({
  data,
  assistant,
  files,
  notifications,
  calendars,
  queryClient,
}: AppProps) {
  const [ownQueryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }),
  );

  return (
    <QueryClientProvider client={queryClient ?? ownQueryClient}>
      <WorkspaceScreen
        data={data}
        assistant={assistant}
        files={files}
        notifications={notifications}
        calendars={calendars}
      />
    </QueryClientProvider>
  );
}
