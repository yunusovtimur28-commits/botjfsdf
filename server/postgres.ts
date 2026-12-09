import { Pool, PoolConfig } from "pg";
import type {
  RegisteredStudent,
  Webinar,
  Homework,
  Submission,
  DiaryEntry,
  TGNotification,
} from "../src/types";

let pool: Pool | null = null;
let schemaReady = false;
let lastInitError: string | null = null;
let initPromise: Promise<Pool | null> | null = null;

function buildPoolConfig(connectionString: string, useSsl: boolean): PoolConfig {
  return {
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };
}

function shouldUseSsl(connectionString: string): boolean {
  if (!connectionString) return false;
  if (connectionString.includes("sslmode=disable")) return false;
  if (connectionString.includes("sslmode=require")) return true;
  if (connectionString.includes(".railway.internal")) return false;
  if (
    process.env.NODE_ENV === "production" ||
    connectionString.includes("rlwy.net") ||
    connectionString.includes("railway.app")
  ) {
    return true;
  }
  return !connectionString.includes("localhost") && !connectionString.includes("127.0.0.1");
}

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

export function getPostgresStatus() {
  return {
    configured: isPostgresConfigured(),
    connected: Boolean(pool && schemaReady),
    lastError: lastInitError,
  };
}

export function getPgPool(): Pool | null {
  return pool;
}

export async function initPostgres(): Promise<Pool | null> {
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (!dbUrl) {
    lastInitError = "DATABASE_URL is not set";
    console.log("[Postgres] DATABASE_URL is not set. Running without PostgreSQL until configured.");
    return null;
  }

  if (pool && schemaReady) {
    return pool;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const preferSsl = shouldUseSsl(dbUrl);
    try {
      const candidate = new Pool(buildPoolConfig(dbUrl, preferSsl));
      await candidate.query("SELECT 1");
      pool = candidate;
    } catch (err: any) {
      const msg = String(err?.message || err);
      // Fallback if internal Railway network or local Postgres does not support SSL
      if (preferSsl && (msg.includes("does not support SSL") || msg.includes("ECONNRESET") || msg.includes("SSL"))) {
        console.warn("[Postgres] SSL connection failed, retrying without SSL:", msg);
        try {
          const fallback = new Pool(buildPoolConfig(dbUrl, false));
          await fallback.query("SELECT 1");
          pool = fallback;
        } catch (fallbackErr: any) {
          lastInitError = String(fallbackErr?.message || fallbackErr);
          console.error("[Postgres] Connection failed:", lastInitError);
          return null;
        }
      } else {
        lastInitError = msg;
        console.error("[Postgres] Connection failed:", lastInitError);
        return null;
      }
    }

    pool.on("error", (err) => {
      console.error("[Postgres] Unexpected idle client error:", err.message);
    });

    try {
      await ensureSchema(pool);
      schemaReady = true;
      lastInitError = null;
      console.log("[Postgres] Connected and schema verified (7 tables ready).");
      return pool;
    } catch (schemaErr: any) {
      lastInitError = String(schemaErr?.message || schemaErr);
      console.error("[Postgres] Failed to initialize schema:", lastInitError);
      return null;
    }
  })().finally(() => {
    initPromise = null;
  });

  return initPromise;
}

export async function ensureSchema(db: Pool): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      login TEXT NOT NULL DEFAULT '',
      telegram_handle TEXT,
      password TEXT,
      added_at TEXT,
      is_first_login BOOLEAN DEFAULT TRUE,
      streak_days INTEGER DEFAULT 0,
      last_visit_date TEXT,
      first_login_date TEXT,
      accessible_months JSONB NOT NULL DEFAULT '[]'::jsonb,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_students_login ON students (login);
    CREATE INDEX IF NOT EXISTS idx_students_name ON students (name);

    CREATE TABLE IF NOT EXISTS webinars (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      block TEXT NOT NULL DEFAULT '',
      description TEXT,
      video_url TEXT,
      video_url_part2 TEXT,
      thumbnail_url TEXT,
      duration TEXT,
      duration_seconds INTEGER DEFAULT 0,
      date TEXT,
      month TEXT,
      linked_homework_id TEXT,
      viewed_position_seconds INTEGER,
      timecodes JSONB NOT NULL DEFAULT '[]'::jsonb,
      materials JSONB NOT NULL DEFAULT '[]'::jsonb,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS homeworks (
      id TEXT PRIMARY KEY,
      webinar_id TEXT,
      title TEXT NOT NULL DEFAULT '',
      block TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'test',
      deadline TEXT,
      deadline_date TEXT,
      month TEXT,
      max_points INTEGER DEFAULT 0,
      description TEXT,
      tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
      test_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
      speaking_prompt JSONB,
      written_prompt JSONB,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      homework_id TEXT NOT NULL DEFAULT '',
      student_name TEXT NOT NULL DEFAULT '',
      student_login TEXT,
      student_id TEXT,
      submitted_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      type TEXT NOT NULL DEFAULT 'test',
      is_late BOOLEAN DEFAULT FALSE,
      test_answers JSONB,
      test_score INTEGER,
      task_answers JSONB,
      criteria_scores JSONB,
      task_feedbacks JSONB,
      written_image_urls JSONB,
      re_record_requested_task_ids JSONB,
      total_score NUMERIC,
      max_score NUMERIC,
      school_grade INTEGER,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_submissions_student_name ON submissions (student_name);
    CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON submissions (student_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_homework_id ON submissions (homework_id);

    CREATE TABLE IF NOT EXISTS diary (
      id TEXT PRIMARY KEY,
      student_name TEXT NOT NULL DEFAULT '',
      student_id TEXT,
      date TEXT,
      section TEXT,
      error_text TEXT,
      correct_answer TEXT,
      explanation TEXT,
      counter INTEGER DEFAULT 1,
      source TEXT,
      last_reviewed_at TEXT,
      task_prompt TEXT,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_diary_student_name ON diary (student_name);
    CREATE INDEX IF NOT EXISTS idx_diary_student_id ON diary (student_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL DEFAULT '',
      time TEXT,
      is_read BOOLEAN DEFAULT FALSE,
      type TEXT,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      file_name TEXT NOT NULL UNIQUE,
      original_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      content_base64 TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

function stripUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    return obj.map(stripUndefined) as unknown as T;
  }
  const res: Record<string, any> = {};
  for (const key of Object.keys(obj as Record<string, any>)) {
    const val = (obj as Record<string, any>)[key];
    if (val !== undefined) {
      res[key] = stripUndefined(val);
    }
  }
  return res as T;
}

function toIntOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export async function isStudentsTableEmpty(db: Pool): Promise<boolean> {
  const res = await db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM students");
  return parseInt(res.rows[0]?.cnt || "0", 10) === 0;
}

// ==================== STUDENTS ====================

export async function listStudents(db: Pool): Promise<RegisteredStudent[]> {
  const res = await db.query<{ id: string; data: any }>(
    "SELECT id, data FROM students ORDER BY created_at ASC, id ASC"
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as RegisteredStudent));
}

export async function upsertStudent(db: Pool, student: RegisteredStudent): Promise<RegisteredStudent> {
  const clean = stripUndefined({ ...student });
  await db.query(
    `INSERT INTO students (
      id, name, login, telegram_handle, password, added_at, is_first_login,
      streak_days, last_visit_date, first_login_date, accessible_months, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      login = EXCLUDED.login,
      telegram_handle = EXCLUDED.telegram_handle,
      password = EXCLUDED.password,
      added_at = EXCLUDED.added_at,
      is_first_login = EXCLUDED.is_first_login,
      streak_days = EXCLUDED.streak_days,
      last_visit_date = EXCLUDED.last_visit_date,
      first_login_date = EXCLUDED.first_login_date,
      accessible_months = EXCLUDED.accessible_months,
      data = EXCLUDED.data,
      updated_at = NOW()`,
    [
      clean.id,
      clean.name || "",
      clean.login || "",
      clean.telegramHandle ?? null,
      clean.password ?? null,
      clean.addedAt ?? null,
      clean.isFirstLogin ?? true,
      toIntOrNull(clean.streakDays) ?? 0,
      clean.lastVisitDate ?? null,
      clean.firstLoginDate ?? null,
      JSON.stringify(Array.isArray(clean.accessibleMonths) ? clean.accessibleMonths : []),
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function mergeUpdateStudent(
  db: Pool,
  id: string,
  patch: Partial<RegisteredStudent>
): Promise<RegisteredStudent | null> {
  const existing = await db.query<{ data: any }>("SELECT data FROM students WHERE id = $1", [id]);
  const prev = existing.rows[0]?.data || {};
  const merged = stripUndefined({ ...prev, ...patch, id }) as RegisteredStudent;
  return upsertStudent(db, merged);
}

export async function deleteStudent(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM students WHERE id = $1", [id]);
}

// ==================== WEBINARS ====================

export async function listWebinars(db: Pool): Promise<Webinar[]> {
  const res = await db.query<{ id: string; data: any }>(
    "SELECT id, data FROM webinars ORDER BY created_at ASC, id ASC"
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as Webinar));
}

export async function upsertWebinar(db: Pool, webinar: Webinar): Promise<Webinar> {
  const clean = stripUndefined({ ...webinar });
  await db.query(
    `INSERT INTO webinars (
      id, title, block, description, video_url, video_url_part2, thumbnail_url,
      duration, duration_seconds, date, month, linked_homework_id,
      viewed_position_seconds, timecodes, materials, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb, $16::jsonb, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      block = EXCLUDED.block,
      description = EXCLUDED.description,
      video_url = EXCLUDED.video_url,
      video_url_part2 = EXCLUDED.video_url_part2,
      thumbnail_url = EXCLUDED.thumbnail_url,
      duration = EXCLUDED.duration,
      duration_seconds = EXCLUDED.duration_seconds,
      date = EXCLUDED.date,
      month = EXCLUDED.month,
      linked_homework_id = EXCLUDED.linked_homework_id,
      viewed_position_seconds = EXCLUDED.viewed_position_seconds,
      timecodes = EXCLUDED.timecodes,
      materials = EXCLUDED.materials,
      data = EXCLUDED.data,
      updated_at = NOW()`,
    [
      clean.id,
      clean.title || "",
      clean.block || "",
      clean.description ?? null,
      clean.videoUrl ?? null,
      clean.videoUrlPart2 ?? null,
      clean.thumbnailUrl ?? null,
      clean.duration ?? null,
      toIntOrNull(clean.durationSeconds) ?? 0,
      clean.date ?? null,
      clean.month ?? null,
      clean.linkedHomeworkId ?? null,
      toIntOrNull(clean.viewedPositionSeconds),
      JSON.stringify(Array.isArray(clean.timecodes) ? clean.timecodes : []),
      JSON.stringify(Array.isArray(clean.materials) ? clean.materials : []),
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function mergeUpdateWebinar(
  db: Pool,
  id: string,
  patch: Partial<Webinar>
): Promise<Webinar> {
  const existing = await db.query<{ data: any }>("SELECT data FROM webinars WHERE id = $1", [id]);
  const prev = existing.rows[0]?.data || {};
  const merged = stripUndefined({ ...prev, ...patch, id }) as Webinar;
  return upsertWebinar(db, merged);
}

export async function deleteWebinar(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM webinars WHERE id = $1", [id]);
}

// ==================== HOMEWORKS ====================

export async function listHomeworks(db: Pool): Promise<Homework[]> {
  const res = await db.query<{ id: string; data: any }>(
    "SELECT id, data FROM homeworks ORDER BY created_at ASC, id ASC"
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as Homework));
}

export async function upsertHomework(db: Pool, hw: Homework): Promise<Homework> {
  const clean = stripUndefined({
    ...hw,
    createdAt: hw.createdAt || new Date().toISOString(),
  });
  await db.query(
    `INSERT INTO homeworks (
      id, webinar_id, title, block, type, deadline, deadline_date, month,
      max_points, description, tasks, test_questions, speaking_prompt, written_prompt, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      webinar_id = EXCLUDED.webinar_id,
      title = EXCLUDED.title,
      block = EXCLUDED.block,
      type = EXCLUDED.type,
      deadline = EXCLUDED.deadline,
      deadline_date = EXCLUDED.deadline_date,
      month = EXCLUDED.month,
      max_points = EXCLUDED.max_points,
      description = EXCLUDED.description,
      tasks = EXCLUDED.tasks,
      test_questions = EXCLUDED.test_questions,
      speaking_prompt = EXCLUDED.speaking_prompt,
      written_prompt = EXCLUDED.written_prompt,
      data = EXCLUDED.data,
      updated_at = NOW()`,
    [
      clean.id,
      clean.webinarId ?? null,
      clean.title || "",
      clean.block || "",
      clean.type || "test",
      clean.deadline ?? null,
      clean.deadlineDate ?? null,
      clean.month ?? null,
      toIntOrNull(clean.maxPoints) ?? 0,
      clean.description ?? null,
      JSON.stringify(Array.isArray(clean.tasks) ? clean.tasks : []),
      JSON.stringify(Array.isArray(clean.testQuestions) ? clean.testQuestions : []),
      clean.speakingPrompt ? JSON.stringify(clean.speakingPrompt) : null,
      clean.writtenPrompt ? JSON.stringify(clean.writtenPrompt) : null,
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function deleteHomework(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM homeworks WHERE id = $1", [id]);
}

// ==================== SUBMISSIONS ====================

export async function listSubmissions(
  db: Pool,
  options: { role?: string; studentName?: string; studentId?: string; limit?: number } = {}
): Promise<Submission[]> {
  const limitVal = Math.min(Math.max(Number(options.limit) || 200, 1), 1000);
  const role = options.role || "";
  const studentName = (options.studentName || "").trim();
  const studentId = (options.studentId || "").trim();

  // Strict server-side filtering for students so other students' submissions are never returned
  if (role !== "teacher") {
    if (!studentName && !studentId) {
      return [];
    }
    const conditions: string[] = [];
    const params: any[] = [];
    if (studentName) {
      params.push(studentName);
      conditions.push(`LOWER(TRIM(student_name)) = LOWER(TRIM($${params.length}))`);
    }
    if (studentId) {
      params.push(studentId);
      conditions.push(`student_id = $${params.length}`);
    }
    params.push(limitVal);
    const sql = `SELECT id, data FROM submissions WHERE (${conditions.join(" OR ")}) ORDER BY updated_at DESC, id ASC LIMIT $${params.length}`;
    const res = await db.query<{ id: string; data: any }>(sql, params);
    return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as Submission));
  }

  const res = await db.query<{ id: string; data: any }>(
    "SELECT id, data FROM submissions ORDER BY updated_at DESC, id ASC LIMIT $1",
    [limitVal]
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as Submission));
}

export async function upsertSubmission(db: Pool, sub: Submission): Promise<Submission> {
  const clean = stripUndefined({ ...sub });
  await db.query(
    `INSERT INTO submissions (
      id, homework_id, student_name, student_login, student_id, submitted_at, status, type, is_late,
      test_answers, test_score, task_answers, criteria_scores, task_feedbacks,
      written_image_urls, re_record_requested_task_ids, total_score, max_score, school_grade, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9,
      $10::jsonb, $11, $12::jsonb, $13::jsonb, $14::jsonb,
      $15::jsonb, $16::jsonb, $17, $18, $19, $20::jsonb, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      homework_id = EXCLUDED.homework_id,
      student_name = EXCLUDED.student_name,
      student_login = EXCLUDED.student_login,
      student_id = EXCLUDED.student_id,
      submitted_at = EXCLUDED.submitted_at,
      status = EXCLUDED.status,
      type = EXCLUDED.type,
      is_late = EXCLUDED.is_late,
      test_answers = EXCLUDED.test_answers,
      test_score = EXCLUDED.test_score,
      task_answers = EXCLUDED.task_answers,
      criteria_scores = EXCLUDED.criteria_scores,
      task_feedbacks = EXCLUDED.task_feedbacks,
      written_image_urls = EXCLUDED.written_image_urls,
      re_record_requested_task_ids = EXCLUDED.re_record_requested_task_ids,
      total_score = EXCLUDED.total_score,
      max_score = EXCLUDED.max_score,
      school_grade = EXCLUDED.school_grade,
      data = EXCLUDED.data,
      updated_at = NOW()`,
    [
      clean.id,
      clean.homeworkId || "",
      clean.studentName || "",
      clean.studentLogin ?? null,
      clean.studentId ?? null,
      clean.submittedAt ?? null,
      clean.status || "pending",
      clean.type || "test",
      Boolean(clean.isLate),
      clean.testAnswers ? JSON.stringify(clean.testAnswers) : null,
      toIntOrNull(clean.testScore),
      clean.taskAnswers ? JSON.stringify(clean.taskAnswers) : null,
      clean.criteriaScores ? JSON.stringify(clean.criteriaScores) : null,
      clean.taskFeedbacks ? JSON.stringify(clean.taskFeedbacks) : null,
      Array.isArray(clean.writtenImageUrls) ? JSON.stringify(clean.writtenImageUrls) : null,
      Array.isArray(clean.reRecordRequestedTaskIds)
        ? JSON.stringify(clean.reRecordRequestedTaskIds)
        : null,
      toNumOrNull(clean.totalScore),
      toNumOrNull(clean.maxScore),
      toIntOrNull(clean.schoolGrade),
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function mergeUpdateSubmission(
  db: Pool,
  id: string,
  patch: Partial<Submission>
): Promise<Submission> {
  const existing = await db.query<{ data: any }>("SELECT data FROM submissions WHERE id = $1", [id]);
  const prev = existing.rows[0]?.data || {};
  const merged = stripUndefined({ ...prev, ...patch, id }) as Submission;
  return upsertSubmission(db, merged);
}

export async function deleteSubmission(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM submissions WHERE id = $1", [id]);
}

export async function deleteSubmissionsForHomework(db: Pool, homeworkId: string): Promise<void> {
  await db.query("DELETE FROM submissions WHERE homework_id = $1", [homeworkId]);
}

// ==================== DIARY ====================

export async function listDiaryEntries(
  db: Pool,
  options: { role?: string; studentName?: string; studentId?: string; limit?: number } = {}
): Promise<DiaryEntry[]> {
  const limitVal = Math.min(Math.max(Number(options.limit) || 200, 1), 1000);
  const role = options.role || "";
  const studentName = (options.studentName || "").trim();
  const studentId = (options.studentId || "").trim();

  // Strict server-side filtering for students
  if (role !== "teacher") {
    if (!studentName && !studentId) {
      return [];
    }
    const conditions: string[] = [];
    const params: any[] = [];
    if (studentName) {
      params.push(studentName);
      conditions.push(`LOWER(TRIM(student_name)) = LOWER(TRIM($${params.length}))`);
    }
    if (studentId) {
      params.push(studentId);
      conditions.push(`student_id = $${params.length}`);
    }
    params.push(limitVal);
    const sql = `SELECT id, data FROM diary WHERE (${conditions.join(" OR ")}) ORDER BY updated_at DESC, id ASC LIMIT $${params.length}`;
    const res = await db.query<{ id: string; data: any }>(sql, params);
    return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as DiaryEntry));
  }

  const res = await db.query<{ id: string; data: any }>(
    "SELECT id, data FROM diary ORDER BY updated_at DESC, id ASC LIMIT $1",
    [limitVal]
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id } as DiaryEntry));
}

export async function upsertDiaryEntry(db: Pool, entry: DiaryEntry & { studentId?: string }): Promise<DiaryEntry> {
  const clean = stripUndefined({ ...entry });
  await db.query(
    `INSERT INTO diary (
      id, student_name, student_id, date, section, error_text, correct_answer,
      explanation, counter, source, last_reviewed_at, task_prompt, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      student_name = EXCLUDED.student_name,
      student_id = EXCLUDED.student_id,
      date = EXCLUDED.date,
      section = EXCLUDED.section,
      error_text = EXCLUDED.error_text,
      correct_answer = EXCLUDED.correct_answer,
      explanation = EXCLUDED.explanation,
      counter = EXCLUDED.counter,
      source = EXCLUDED.source,
      last_reviewed_at = EXCLUDED.last_reviewed_at,
      task_prompt = EXCLUDED.task_prompt,
      data = EXCLUDED.data,
      updated_at = NOW()`,
    [
      clean.id,
      clean.studentName || "",
      (clean as any).studentId ?? null,
      clean.date ?? null,
      clean.section ?? null,
      clean.errorText ?? null,
      clean.correctAnswer ?? null,
      clean.explanation ?? null,
      toIntOrNull(clean.counter) ?? 1,
      clean.source ?? null,
      clean.lastReviewedAt ?? null,
      clean.taskPrompt ?? null,
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function mergeUpdateDiaryEntry(
  db: Pool,
  id: string,
  patch: Partial<DiaryEntry>
): Promise<DiaryEntry> {
  const existing = await db.query<{ data: any }>("SELECT data FROM diary WHERE id = $1", [id]);
  const prev = existing.rows[0]?.data || {};
  const merged = stripUndefined({ ...prev, ...patch, id }) as DiaryEntry;
  return upsertDiaryEntry(db, merged);
}

export async function deleteDiaryEntry(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM diary WHERE id = $1", [id]);
}

// ==================== NOTIFICATIONS ====================

export async function listNotifications(db: Pool): Promise<TGNotification[]> {
  const res = await db.query<{ id: string; is_read: boolean; data: any }>(
    "SELECT id, is_read, data FROM notifications ORDER BY created_at DESC, id ASC LIMIT 200"
  );
  return res.rows.map((r) => ({ ...(r.data || {}), id: r.id, isRead: r.data?.isRead ?? r.is_read } as TGNotification));
}

export async function upsertNotification(db: Pool, notif: TGNotification): Promise<TGNotification> {
  const clean = stripUndefined({ ...notif });
  await db.query(
    `INSERT INTO notifications (id, title, text, time, is_read, type, data, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title,
       text = EXCLUDED.text,
       time = EXCLUDED.time,
       is_read = EXCLUDED.is_read,
       type = EXCLUDED.type,
       data = EXCLUDED.data,
       updated_at = NOW()`,
    [
      clean.id,
      clean.title || "",
      clean.text || "",
      clean.time ?? null,
      Boolean(clean.isRead),
      clean.type ?? null,
      JSON.stringify(clean),
    ]
  );
  return clean;
}

export async function markNotificationRead(db: Pool, id: string): Promise<void> {
  await db.query(
    `UPDATE notifications
     SET is_read = TRUE,
         data = data || '{"isRead": true}'::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [id]
  );
}

export async function deleteNotification(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM notifications WHERE id = $1", [id]);
}

// ==================== UPLOADED FILES ====================

export interface UploadedFileRecord {
  id: string;
  fileName: string;
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
  contentBase64: string;
}

export async function upsertUploadedFile(db: Pool, file: UploadedFileRecord): Promise<void> {
  await db.query(
    `INSERT INTO uploaded_files (id, file_name, original_name, mime_type, size_bytes, content_base64)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO UPDATE SET
       file_name = EXCLUDED.file_name,
       original_name = EXCLUDED.original_name,
       mime_type = EXCLUDED.mime_type,
       size_bytes = EXCLUDED.size_bytes,
       content_base64 = EXCLUDED.content_base64`,
    [
      file.id,
      file.fileName,
      file.originalName ?? file.fileName,
      file.mimeType ?? "application/octet-stream",
      toIntOrNull(file.sizeBytes) ?? 0,
      file.contentBase64,
    ]
  );
}

export async function getUploadedFileByName(
  db: Pool,
  fileName: string
): Promise<UploadedFileRecord | null> {
  const res = await db.query<{
    id: string;
    file_name: string;
    original_name: string | null;
    mime_type: string | null;
    size_bytes: number | null;
    content_base64: string;
  }>(
    "SELECT id, file_name, original_name, mime_type, size_bytes, content_base64 FROM uploaded_files WHERE file_name = $1 LIMIT 1",
    [fileName]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    fileName: row.file_name,
    originalName: row.original_name ?? undefined,
    mimeType: row.mime_type ?? undefined,
    sizeBytes: row.size_bytes ?? undefined,
    contentBase64: row.content_base64,
  };
}
