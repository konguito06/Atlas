import type { SqlDatabase } from "./sql-database";

// The on-device schema, one entry per version. Never edit an entry that has
// shipped: add a new one. The CHECK rules mirror the server's, as a backstop
// behind the validation in the apps.
const MIGRATIONS: string[] = [
  `
  CREATE TABLE documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 300),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE deadlines (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    due_date TEXT NOT NULL,
    due_time TEXT,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE timetables (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    days TEXT NOT NULL,
    start_hour INTEGER NOT NULL,
    end_hour INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
      start_hour BETWEEN 0 AND 23
      AND end_hour BETWEEN 1 AND 24
      AND end_hour > start_hour
    )
  );

  CREATE TABLE timetable_entries (
    id TEXT PRIMARY KEY,
    timetable_id TEXT NOT NULL REFERENCES timetables (id),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 100),
    day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 7),
    start_minute INTEGER NOT NULL,
    end_minute INTEGER NOT NULL,
    location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 100),
    color TEXT NOT NULL
      CHECK (color IN ('slate', 'blue', 'green', 'amber', 'rose', 'violet')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (
      start_minute BETWEEN 0 AND 1439
      AND end_minute BETWEEN 1 AND 1440
      AND end_minute > start_minute
    )
  );

  CREATE INDEX timetable_entries_timetable_id
    ON timetable_entries (timetable_id);
  `,
  // Deadlines grow into tasks. Every existing deadline becomes a task.
  `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    color TEXT NOT NULL
      CHECK (color IN ('slate', 'blue', 'green', 'amber', 'rose', 'violet')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
    status TEXT NOT NULL DEFAULT 'todo'
      CHECK (status IN ('todo', 'doing', 'done')),
    priority TEXT NOT NULL DEFAULT 'none'
      CHECK (priority IN ('none', 'low', 'medium', 'high')),
    due_date TEXT,
    due_time TEXT,
    project_id TEXT REFERENCES projects (id),
    parent_id TEXT REFERENCES tasks (id),
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (due_time IS NULL OR due_date IS NOT NULL)
  );

  CREATE INDEX tasks_parent_id ON tasks (parent_id);

  INSERT INTO tasks
    (id, title, status, due_date, due_time, completed_at, created_at, updated_at)
  SELECT
    id,
    title,
    CASE completed WHEN 1 THEN 'done' ELSE 'todo' END,
    due_date,
    due_time,
    CASE completed WHEN 1 THEN updated_at END,
    created_at,
    updated_at
  FROM deadlines;

  DROP TABLE deadlines;
  `,
  // Exams, and the option of pointing a task at the exam it prepares for.
  `
  CREATE TABLE exams (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 1 AND 100),
    date TEXT NOT NULL,
    time TEXT,
    location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 100),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  ALTER TABLE tasks ADD COLUMN exam_id TEXT REFERENCES exams (id);
  `,
  // Events: things that happen on one date, unlike the weekly timetable.
  `
  CREATE TABLE events (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 100),
    date TEXT NOT NULL,
    start_minute INTEGER,
    end_minute INTEGER,
    location TEXT NOT NULL DEFAULT '' CHECK (length(location) <= 100),
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 5000),
    color TEXT NOT NULL
      CHECK (color IN ('slate', 'blue', 'green', 'amber', 'rose', 'violet')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- Both times or neither. Written this way because a CHECK that
    -- evaluates to NULL passes, which a half-filled pair would otherwise do.
    CHECK ((start_minute IS NULL) = (end_minute IS NULL)),
    CHECK (
      start_minute IS NULL
      OR (
        start_minute BETWEEN 0 AND 1439
        AND end_minute BETWEEN 1 AND 1440
        AND end_minute > start_minute
      )
    )
  );

  CREATE INDEX events_date ON events (date);
  `,
  // The document library: folders, favourites, and a type for each document
  // so that other kinds of document can join rich text later.
  `
  CREATE TABLE folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  ALTER TABLE documents ADD COLUMN folder_id TEXT REFERENCES folders (id);
  ALTER TABLE documents
    ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1));
  ALTER TABLE documents ADD COLUMN type TEXT NOT NULL DEFAULT 'text';
  `,
  // The trash: a deleted document keeps its row, with the time it was
  // deleted, until it is restored or deleted for good.
  `
  ALTER TABLE documents ADD COLUMN deleted_at TEXT;
  `,
  // Links from documents to the tasks, events and exams they are for.
  `
  CREATE TABLE document_links (
    document_id TEXT NOT NULL REFERENCES documents (id),
    kind TEXT NOT NULL CHECK (kind IN ('task', 'event', 'exam')),
    target_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (document_id, kind, target_id)
  );

  CREATE INDEX document_links_target ON document_links (kind, target_id);
  `,
  // Imported files: the document records what was imported and the text
  // found in it; the file itself is kept in a folder beside the database.
  `
  ALTER TABLE documents ADD COLUMN file_stored_name TEXT;
  ALTER TABLE documents ADD COLUMN file_original_name TEXT;
  ALTER TABLE documents ADD COLUMN file_size INTEGER
    CHECK (file_size IS NULL OR file_size >= 0);
  ALTER TABLE documents ADD COLUMN file_kind TEXT
    CHECK (file_kind IS NULL OR file_kind IN ('pdf', 'image', 'other'));
  ALTER TABLE documents ADD COLUMN file_text TEXT;
  `,
  // Auto-delete: a document can go to the trash once its events are over.
  `
  ALTER TABLE documents
    ADD COLUMN auto_trash INTEGER NOT NULL DEFAULT 0 CHECK (auto_trash IN (0, 1));
  `,
  // Repeating events: the rule and its skipped dates, as JSON.
  `
  ALTER TABLE events ADD COLUMN repeat TEXT;
  `,
  // Repeating tasks: the rule, and on a task added by finishing one, the
  // task it followed.
  `
  ALTER TABLE tasks ADD COLUMN repeat TEXT;
  ALTER TABLE tasks ADD COLUMN repeat_of TEXT;
  `,
  // Reminders: minutes before, on events, tasks and exams; and the
  // reminders already sent, so none is sent twice.
  `
  ALTER TABLE events ADD COLUMN reminder INTEGER
    CHECK (reminder IS NULL OR reminder BETWEEN 0 AND 2880);
  ALTER TABLE tasks ADD COLUMN reminder INTEGER
    CHECK (reminder IS NULL OR reminder BETWEEN 0 AND 2880);
  ALTER TABLE exams ADD COLUMN reminder INTEGER
    CHECK (reminder IS NULL OR reminder BETWEEN 0 AND 2880);
  CREATE TABLE sent_reminders (
    key TEXT PRIMARY KEY,
    sent_at TEXT NOT NULL
  );
  `,
  // Time blocks: an event can be time set aside for a task or an exam.
  `
  ALTER TABLE events ADD COLUMN task_id TEXT REFERENCES tasks (id);
  ALTER TABLE events ADD COLUMN exam_id TEXT REFERENCES exams (id);
  `,
  // Outside calendars: each iCal link, and what was last read from it.
  `
  CREATE TABLE calendar_feeds (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    url TEXT NOT NULL CHECK (length(url) BETWEEN 1 AND 2000),
    color TEXT NOT NULL,
    events TEXT NOT NULL DEFAULT '[]',
    synced_at TEXT,
    error TEXT,
    created_at TEXT NOT NULL
  );
  `,
  // Habits, and the days each was done.
  `
  CREATE TABLE habits (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    days TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE habit_checks (
    habit_id TEXT NOT NULL REFERENCES habits (id),
    date TEXT NOT NULL,
    PRIMARY KEY (habit_id, date)
  );
  `,
  // The daily journal: one entry a day, its words kept as plain text too
  // for search and lists.
  `
  CREATE TABLE journal_entries (
    date TEXT PRIMARY KEY,
    content TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    mood INTEGER CHECK (mood IS NULL OR mood BETWEEN 1 AND 5),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  // Goals, and what leads to each: tasks, projects and habits.
  `
  CREATE TABLE goals (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    notes TEXT NOT NULL DEFAULT '',
    target_date TEXT,
    measure_current REAL,
    measure_target REAL,
    measure_unit TEXT,
    achieved_at TEXT,
    created_at TEXT NOT NULL,
    CHECK ((measure_target IS NULL) = (measure_current IS NULL)),
    CHECK (measure_target IS NULL OR measure_target > 0)
  );
  CREATE TABLE goal_links (
    goal_id TEXT NOT NULL REFERENCES goals (id),
    kind TEXT NOT NULL CHECK (kind IN ('task', 'project', 'habit')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (goal_id, kind, target_id)
  );
  `,
];

/** Brings the on-device database up to the current schema. Safe to rerun. */
export async function migrate(db: SqlDatabase): Promise<void> {
  const [row] = await db.select<{ user_version: number }>(
    "PRAGMA user_version",
  );
  const current = row?.user_version ?? 0;

  for (let version = current; version < MIGRATIONS.length; version++) {
    // One call, so the whole step runs on one connection and either all of
    // it applies or none of it does.
    await db.execute(
      `BEGIN; ${MIGRATIONS[version]} PRAGMA user_version = ${version + 1}; COMMIT;`,
    );
  }
}
