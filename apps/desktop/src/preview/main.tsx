// A development preview: the real app in a browser, over in-memory sample
// data, so the interface can be looked at without the Tauri window. Served
// by `pnpm dev` at /preview.html; never part of the built app.

import type { AssistantEngine } from "@atlas/core";
import { addDays, markdownToDocument, toLocalDate } from "@atlas/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WorkspaceScreen } from "@/features/workspace/workspace-screen";
import {
  createFakeData,
  documentNamed,
  eventNamed,
  examNamed,
  fakeAssistantAccess,
  taskNamed,
} from "@/test/fakes";
import "../index.css";

const today = toLocalDate(new Date());
const day = (offset: number) => addDays(today, offset);
const weekday = (new Date().getDay() || 7) as 1 | 2 | 3 | 4 | 5 | 6 | 7;

const data = createFakeData({
  documents: [
    documentNamed("Redes — lab report", "d1", {
      updatedAt: new Date().toISOString(),
      favorite: true,
    }),
    documentNamed("Análise Matemática 2 notes", "d2", {
      updatedAt: new Date(Date.now() - 864e5).toISOString(),
    }),
    documentNamed("LBAW — project plan", "d3", {
      updatedAt: new Date(Date.now() - 3 * 864e5).toISOString(),
    }),
  ],
  projects: [
    { id: "p1", name: "LBAW", color: "blue" },
    { id: "p2", name: "Training", color: "green" },
  ],
  tasks: [
    taskNamed("Finish Redes report", {
      dueDate: today,
      priority: "high",
      projectId: "p1",
    }),
    taskNamed("Review Análise Matemática 2", { dueDate: today }),
    taskNamed("Book physio", { dueDate: day(-1) }),
    taskNamed("LBAW — Entrega P1", { dueDate: day(3), projectId: "p1" }),
    taskNamed("Gym", { dueDate: day(1), projectId: "p2" }),
    taskNamed("Email the tutor", { dueDate: today, status: "done" }),
  ],
  exams: [
    examNamed("Análise Matemática 2 — Teste 2", day(2), { time: "14:00" }),
    examNamed("Redes de Computadores", day(9), { time: "09:00" }),
  ],
  events: [
    eventNamed("Table tennis — training", today, 1230, 1320),
    eventNamed("Study group", day(1), 960, 1080),
    // Time blocks this week and last, for Review.
    ...[-1, -3, -8, -9].map((offset) =>
      eventNamed("LBAW — Entrega P1", day(offset), 600, 720, {
        id: `block-lbaw-${offset}`,
        taskId: "LBAW — Entrega P1",
      }),
    ),
    ...[-2, -6].map((offset) =>
      eventNamed("Study: Análise", day(offset), 840, 945, {
        id: `block-am-${offset}`,
        examId: "Análise Matemática 2 — Teste 2",
      }),
    ),
    eventNamed("TTC Altena — match", day(5)),
  ],
  timetables: [
    {
      id: "t1",
      name: "Semester 1",
      days: [1, 2, 3, 4, 5, 6, 7],
      startHour: 8,
      endHour: 22,
    },
  ],
  entries: [
    {
      id: "e1",
      timetableId: "t1",
      title: "Redes",
      day: weekday,
      startMinute: 540,
      endMinute: 630,
      location: "B003",
      color: "blue",
    },
    {
      id: "e2",
      timetableId: "t1",
      title: "Análise Matemática 2",
      day: weekday,
      startMinute: 660,
      endMinute: 780,
      location: "B201",
      color: "violet",
    },
    {
      id: "e3",
      timetableId: "t1",
      title: "LBAW",
      day: weekday,
      startMinute: 900,
      endMinute: 1020,
      location: "Lab 2",
      color: "green",
    },
  ],
  habits: [
    {
      id: "read",
      name: "Read 20 minutes",
      days: [1, 2, 3, 4, 5, 6, 7],
      color: "green",
      createdAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    },
    {
      id: "gym",
      name: "Gym",
      days: [1, 3, 5],
      color: "rose",
      createdAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    },
    {
      id: "plan",
      name: "Plan tomorrow",
      days: [1, 2, 3, 4, 5],
      color: "blue",
      createdAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
    },
  ],
  habitChecks: [1, 2, 3, 4, 6, 7, 8, 9, 10, 12].flatMap((ago) => [
    { habitId: "read", date: day(-ago) },
    ...(ago % 2 === 0 ? [{ habitId: "gym", date: day(-ago) }] : []),
    { habitId: "plan", date: day(-ago) },
  ]),
  journal: [
    {
      date: day(-1),
      mood: 4,
      content: markdownToDocument(
        "Finished the Redes report draft. Gym in the evening, then an early night.",
      ),
    },
    {
      date: day(-2),
      mood: 2,
      content: markdownToDocument(
        "Couldn't focus on Análise. Too much coffee, not enough sleep.",
      ),
    },
    {
      date: day(-4),
      mood: 5,
      content: markdownToDocument("Table tennis win, dinner with Ana."),
    },
  ],
  goals: [
    {
      id: "stats",
      title: "Pass Análise Matemática 2",
      notes: "",
      targetDate: day(2),
      measure: null,
      links: [{ kind: "habit", targetId: "read" }],
      achievedAt: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: "run",
      title: "Run 10 km",
      notes: "",
      targetDate: day(60),
      measure: { current: 6.5, target: 10, unit: "km" },
      links: [{ kind: "habit", targetId: "gym" }],
      achievedAt: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: "read-books",
      title: "Read 12 books this year",
      notes: "",
      targetDate: null,
      measure: { current: 12, target: 12, unit: "books" },
      links: [],
      achievedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      createdAt: new Date().toISOString(),
    },
  ],
  // An outside calendar, as if downloaded a few minutes ago.
  calendars: [
    {
      id: "google",
      name: "Google",
      url: "https://example.com/preview.ics",
      color: "rose",
      syncedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
      error: null,
      createdAt: new Date().toISOString(),
      events: [
        {
          id: "lunch",
          title: "Lunch with Ana",
          date: today,
          startMinute: 780,
          endMinute: 840,
          location: "Café Piolho",
        },
        {
          id: "dentist",
          title: "Dentist",
          date: day(1),
          startMinute: 600,
          endMinute: 660,
          location: "",
        },
        {
          id: "holiday",
          title: "Public holiday",
          date: day(2),
          startMinute: null,
          endMinute: null,
          location: "",
        },
      ],
    },
  ],
});

// Calendars answer with nothing new in the preview; the sample one stays.
const calendars = {
  fetch: () =>
    Promise.reject(new Error("The design preview downloads nothing.")),
};

// ?assistant=1 connects a stand-in that only says it is a preview, so the
// connected look can be seen. No model is ever called here.
const previewEngine: AssistantEngine = {
  async reply(_conversation, { onText }) {
    await new Promise((done) => setTimeout(done, 1200));
    onText("This is the design preview, so no model is connected.");
  },
};
const assistant = new URLSearchParams(location.search).has("assistant")
  ? fakeAssistantAccess(previewEngine)
  : undefined;

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <WorkspaceScreen
        data={data}
        assistant={assistant}
        calendars={calendars}
      />
    </QueryClientProvider>
  </StrictMode>,
);
