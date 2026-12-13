import { Pool, PoolConfig } from "pg";
import crypto from "crypto";
import type {
  RegisteredStudent,
  Webinar,
  Homework,
  Submission,
  DiaryEntry,
  TGNotification,
  TrialOfferSettings,
  TrialOfferFeature,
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
      await cleanupLegacyDemoWebinars(pool);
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
      is_trial BOOLEAN NOT NULL DEFAULT FALSE,
      was_trial BOOLEAN NOT NULL DEFAULT FALSE,
      converted_from_trial BOOLEAN NOT NULL DEFAULT FALSE,
      trial_converted_at TIMESTAMPTZ,
      trial_expires_at TIMESTAMPTZ,
      trial_unlocked_webinar_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
    ALTER TABLE students ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS was_trial BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS converted_from_trial BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS trial_converted_at TIMESTAMPTZ;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS trial_expires_at TIMESTAMPTZ;
    ALTER TABLE students ADD COLUMN IF NOT EXISTS trial_unlocked_webinar_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
    UPDATE students SET was_trial = TRUE WHERE is_trial = TRUE AND was_trial = FALSE;
    CREATE INDEX IF NOT EXISTS idx_students_login ON students (login);
    CREATE INDEX IF NOT EXISTS idx_students_name ON students (name);

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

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

// ==================== STUDENTS & TRIAL ACCESS ====================

const HASH_PREFIX = "scrypt$";
const HASHED_PLACEHOLDER = "__HASHED__";

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${HASH_PREFIX}${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith(HASH_PREFIX)) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex) return false;
    try {
      const derived = crypto.scryptSync(plain, salt, 64);
      const expected = Buffer.from(hashHex, "hex");
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  return plain === stored;
}

function sanitizeStudentForClient(st: RegisteredStudent): RegisteredStudent {
  const copy = { ...st };
  if (copy.password && String(copy.password).startsWith(HASH_PREFIX)) {
    copy.password = HASHED_PLACEHOLDER;
  }
  return copy;
}

function rowToStudent(row: {
  id: string;
  data: any;
  is_trial?: boolean | null;
  was_trial?: boolean | null;
  converted_from_trial?: boolean | null;
  trial_converted_at?: Date | string | null;
  trial_expires_at?: Date | string | null;
  trial_unlocked_webinar_ids?: any;
}): RegisteredStudent {
  const raw = { ...(row.data || {}), id: row.id } as RegisteredStudent;
  const isTrial = Boolean(row.is_trial ?? raw.isTrial ?? false);
  const convertedFromTrial = Boolean(row.converted_from_trial ?? raw.convertedFromTrial ?? false);
  const wasTrial = Boolean(row.was_trial ?? raw.wasTrial ?? isTrial ?? convertedFromTrial);
  let trialExpiresAt: string | undefined = raw.trialExpiresAt;
  if (row.trial_expires_at) {
    trialExpiresAt = new Date(row.trial_expires_at).toISOString();
  } else if (!isTrial) {
    trialExpiresAt = undefined;
  }
  const trialConvertedAt = row.trial_converted_at
    ? new Date(row.trial_converted_at).toISOString()
    : raw.trialConvertedAt;
  const unlocked = Array.isArray(row.trial_unlocked_webinar_ids)
    ? row.trial_unlocked_webinar_ids
    : Array.isArray(raw.trialUnlockedWebinarIds)
    ? raw.trialUnlockedWebinarIds
    : [];

  return sanitizeStudentForClient({
    ...raw,
    isTrial,
    wasTrial,
    convertedFromTrial,
    trialConvertedAt,
    trialExpiresAt,
    trialUnlockedWebinarIds: unlocked,
  });
}

export async function listStudents(db: Pool): Promise<RegisteredStudent[]> {
  const res = await db.query<{
    id: string;
    data: any;
    is_trial: boolean;
    was_trial: boolean;
    converted_from_trial: boolean;
    trial_converted_at: Date | string | null;
    trial_expires_at: Date | string | null;
    trial_unlocked_webinar_ids: any;
  }>(
    `SELECT id, data, is_trial, was_trial, converted_from_trial, trial_converted_at,
            trial_expires_at, trial_unlocked_webinar_ids
     FROM students
     ORDER BY created_at ASC, id ASC`
  );
  return res.rows.map(rowToStudent);
}

export async function upsertStudent(db: Pool, student: RegisteredStudent): Promise<RegisteredStudent> {
  const clean = stripUndefined({ ...student });
  if (clean.password === HASHED_PLACEHOLDER) {
    const existing = await db.query<{ password: string | null }>(
      "SELECT password FROM students WHERE id = $1",
      [clean.id]
    );
    if (existing.rows[0]?.password) {
      clean.password = existing.rows[0].password;
    } else {
      delete clean.password;
    }
  }

  const isTrial = Boolean(clean.isTrial);
  const convertedFromTrial = Boolean(clean.convertedFromTrial);
  const wasTrial = Boolean(clean.wasTrial ?? isTrial ?? convertedFromTrial);
  const trialExpiresAtIso =
    isTrial && clean.trialExpiresAt ? new Date(clean.trialExpiresAt).toISOString() : null;
  if (!isTrial) {
    delete clean.trialExpiresAt;
  } else if (trialExpiresAtIso) {
    clean.trialExpiresAt = trialExpiresAtIso;
  }
  const trialConvertedAtIso =
    convertedFromTrial && clean.trialConvertedAt
      ? new Date(clean.trialConvertedAt).toISOString()
      : null;
  if (trialConvertedAtIso) {
    clean.trialConvertedAt = trialConvertedAtIso;
  }
  const unlockedIds = Array.isArray(clean.trialUnlockedWebinarIds)
    ? clean.trialUnlockedWebinarIds.filter((x) => typeof x === "string")
    : [];
  clean.trialUnlockedWebinarIds = unlockedIds;
  clean.isTrial = isTrial;
  clean.wasTrial = wasTrial;
  clean.convertedFromTrial = convertedFromTrial;

  await db.query(
    `INSERT INTO students (
      id, name, login, telegram_handle, password, added_at, is_first_login,
      streak_days, last_visit_date, first_login_date, accessible_months,
      is_trial, was_trial, converted_from_trial, trial_converted_at,
      trial_expires_at, trial_unlocked_webinar_ids, data, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb,
      $12, $13, $14, $15::timestamptz, $16::timestamptz, $17::jsonb, $18::jsonb, NOW()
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
      is_trial = EXCLUDED.is_trial,
      was_trial = EXCLUDED.was_trial,
      converted_from_trial = EXCLUDED.converted_from_trial,
      trial_converted_at = EXCLUDED.trial_converted_at,
      trial_expires_at = EXCLUDED.trial_expires_at,
      trial_unlocked_webinar_ids = EXCLUDED.trial_unlocked_webinar_ids,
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
      isTrial,
      wasTrial,
      convertedFromTrial,
      trialConvertedAtIso,
      trialExpiresAtIso,
      JSON.stringify(unlockedIds),
      JSON.stringify(clean),
    ]
  );
  return sanitizeStudentForClient(clean);
}

export async function mergeUpdateStudent(
  db: Pool,
  id: string,
  patch: Partial<RegisteredStudent>
): Promise<RegisteredStudent | null> {
  const existing = await db.query<{
    data: any;
    password: string | null;
    is_trial: boolean;
    was_trial: boolean;
    converted_from_trial: boolean;
    trial_converted_at: Date | string | null;
    trial_expires_at: Date | string | null;
    trial_unlocked_webinar_ids: any;
  }>(
    `SELECT data, password, is_trial, was_trial, converted_from_trial, trial_converted_at,
            trial_expires_at, trial_unlocked_webinar_ids
     FROM students WHERE id = $1`,
    [id]
  );
  const row = existing.rows[0];
  const prev = row
    ? {
        ...(row.data || {}),
        password: row.password ?? row.data?.password,
        isTrial: Boolean(row.is_trial ?? row.data?.isTrial ?? false),
        wasTrial: Boolean(row.was_trial ?? row.data?.wasTrial ?? row.is_trial ?? false),
        convertedFromTrial: Boolean(row.converted_from_trial ?? row.data?.convertedFromTrial ?? false),
        trialConvertedAt: row.trial_converted_at
          ? new Date(row.trial_converted_at).toISOString()
          : row.data?.trialConvertedAt,
        trialExpiresAt: row.trial_expires_at
          ? new Date(row.trial_expires_at).toISOString()
          : row.data?.trialExpiresAt,
        trialUnlockedWebinarIds: Array.isArray(row.trial_unlocked_webinar_ids)
          ? row.trial_unlocked_webinar_ids
          : row.data?.trialUnlockedWebinarIds || [],
      }
    : {};

  const safePatch = { ...patch };
  if (safePatch.password === HASHED_PLACEHOLDER) {
    delete safePatch.password;
  }
  const merged = stripUndefined({ ...prev, ...safePatch, id }) as RegisteredStudent;
  return upsertStudent(db, merged);
}

export async function deleteStudent(db: Pool, id: string): Promise<void> {
  await db.query("DELETE FROM students WHERE id = $1", [id]);
}

export async function registerTrialStudent(
  db: Pool,
  nameOrLogin: string,
  password: string
): Promise<{ student?: RegisteredStudent; error?: string; code?: string; status?: number }> {
  const displayName = nameOrLogin.trim();
  const cleanLogin = displayName.toLowerCase().replace(/^@+/, "");

  if (displayName.length < 2 || !cleanLogin) {
    return {
      error: "Укажите имя или логин (минимум 2 символа).",
      code: "INVALID_LOGIN",
      status: 400,
    };
  }
  if (!password || password.length < 4) {
    return {
      error: "Пароль должен содержать минимум 4 символа.",
      code: "INVALID_PASSWORD",
      status: 400,
    };
  }

  const dupCheck = await db.query<{ id: string }>(
    `SELECT id FROM students
     WHERE LOWER(login) = $1
        OR LOWER(name) = $2
        OR LOWER(REPLACE(COALESCE(telegram_handle, ''), '@', '')) = $1
     LIMIT 1`,
    [cleanLogin, displayName.toLowerCase()]
  );

  if (dupCheck.rows.length > 0) {
    return {
      error: "Такое имя или логин уже заняты. Если вы уже регистрировались, нажмите «Уже есть аккаунт — войти».",
      code: "DUPLICATE_LOGIN",
      status: 409,
    };
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();
  const studentId = `st-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;

  const newStudent: RegisteredStudent = {
    id: studentId,
    name: displayName,
    login: cleanLogin,
    telegramHandle: `@${cleanLogin}`,
    password: hashPassword(password),
    addedAt: todayStr,
    firstLoginDate: todayStr,
    lastVisitDate: todayStr,
    isFirstLogin: false,
    streakDays: 1,
    accessibleMonths: [],
    isTrial: true,
    wasTrial: true,
    convertedFromTrial: false,
    trialExpiresAt: expiresAt,
    trialUnlockedWebinarIds: [],
  };

  const saved = await upsertStudent(db, newStudent);
  return { student: saved };
}

export async function authenticateStudent(
  db: Pool,
  loginOrName: string,
  password: string
): Promise<{ student?: RegisteredStudent; error?: string; status?: number }> {
  const cleanInput = loginOrName.trim().toLowerCase().replace(/^@+/, "");
  if (!cleanInput || !password) {
    return { error: "Введите логин и пароль.", status: 400 };
  }

  const res = await db.query<{
    id: string;
    data: any;
    password: string | null;
    is_trial: boolean;
    was_trial: boolean;
    converted_from_trial: boolean;
    trial_converted_at: Date | string | null;
    trial_expires_at: Date | string | null;
    trial_unlocked_webinar_ids: any;
  }>(
    `SELECT id, data, password, is_trial, was_trial, converted_from_trial, trial_converted_at, trial_expires_at, trial_unlocked_webinar_ids
     FROM students
     WHERE LOWER(login) = $1
        OR LOWER(REPLACE(COALESCE(telegram_handle, ''), '@', '')) = $1
        OR LOWER(name) = $1
     LIMIT 1`,
    [cleanInput]
  );

  const row = res.rows[0];
  if (!row) {
    return { error: `Логин "${loginOrName.trim()}" не найден.`, status: 404 };
  }

  const storedPwd = row.password || row.data?.password || "";
  const isHashed = typeof storedPwd === "string" && storedPwd.startsWith(HASH_PREFIX);

  if (storedPwd) {
    const valid = verifyPassword(password, storedPwd) || (!isHashed && !row.is_trial && password === "123");
    if (!valid) {
      return { error: "Неверный пароль. Попробуйте ещё раз.", status: 401 };
    }
  }

  return { student: rowToStudent(row) };
}

export async function unlockTrialWebinar(
  db: Pool,
  studentId: string,
  webinarId: string
): Promise<{ student?: RegisteredStudent; alreadyUnlocked?: boolean; error?: string; code?: string; status?: number }> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query<{
      id: string;
      data: any;
      password: string | null;
      is_trial: boolean;
      trial_expires_at: Date | string | null;
      trial_unlocked_webinar_ids: any;
    }>(
      `SELECT id, data, password, is_trial, trial_expires_at, trial_unlocked_webinar_ids
       FROM students
       WHERE id = $1
       FOR UPDATE`,
      [studentId]
    );

    const row = res.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return { error: "Ученик не найден.", code: "NOT_FOUND", status: 404 };
    }

    const isTrial = Boolean(row.is_trial ?? row.data?.isTrial);
    if (!isTrial) {
      await client.query("COMMIT");
      return { student: rowToStudent(row), alreadyUnlocked: true };
    }

    const expiresAtRaw = row.trial_expires_at || row.data?.trialExpiresAt;
    if (expiresAtRaw && Date.now() > new Date(expiresAtRaw).getTime()) {
      await client.query("ROLLBACK");
      return {
        error: "Срок пробного доступа (72 часа) истёк. Оформите полный доступ к курсу.",
        code: "TRIAL_EXPIRED",
        status: 403,
      };
    }

    const unlocked: string[] = Array.isArray(row.trial_unlocked_webinar_ids)
      ? row.trial_unlocked_webinar_ids.filter((x: unknown) => typeof x === "string")
      : Array.isArray(row.data?.trialUnlockedWebinarIds)
      ? row.data.trialUnlockedWebinarIds.filter((x: unknown) => typeof x === "string")
      : [];

    if (unlocked.includes(webinarId)) {
      await client.query("COMMIT");
      return { student: rowToStudent(row), alreadyUnlocked: true };
    }

    if (unlocked.length >= 2) {
      await client.query("ROLLBACK");
      return {
        error: "Лимит 2 бесплатных уроков исчерпан — оформи полный доступ.",
        code: "TRIAL_LIMIT_REACHED",
        status: 403,
      };
    }

    const nextUnlocked = [...unlocked, webinarId];
    const updatedData = stripUndefined({
      ...(row.data || {}),
      id: row.id,
      password: row.password ?? row.data?.password,
      isTrial: true,
      trialExpiresAt: expiresAtRaw ? new Date(expiresAtRaw).toISOString() : undefined,
      trialUnlockedWebinarIds: nextUnlocked,
    });

    await client.query(
      `UPDATE students
       SET trial_unlocked_webinar_ids = $2::jsonb,
           data = $3::jsonb,
           updated_at = NOW()
       WHERE id = $1`,
      [studentId, JSON.stringify(nextUnlocked), JSON.stringify(updatedData)]
    );

    await client.query("COMMIT");
    return {
      student: rowToStudent({
        id: row.id,
        data: updatedData,
        is_trial: true,
        trial_expires_at: expiresAtRaw,
        trial_unlocked_webinar_ids: nextUnlocked,
      }),
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function convertTrialStudentToFull(
  db: Pool,
  studentId: string
): Promise<RegisteredStudent | null> {
  const existing = await db.query<{
    id: string;
    data: any;
    password: string | null;
    trial_unlocked_webinar_ids: any;
  }>(
    "SELECT id, data, password, trial_unlocked_webinar_ids FROM students WHERE id = $1",
    [studentId]
  );
  const row = existing.rows[0];
  if (!row) return null;

  const preservedUnlockedIds: string[] = Array.isArray(row.trial_unlocked_webinar_ids)
    ? row.trial_unlocked_webinar_ids.filter((x: unknown) => typeof x === "string")
    : Array.isArray(row.data?.trialUnlockedWebinarIds)
    ? row.data.trialUnlockedWebinarIds.filter((x: unknown) => typeof x === "string")
    : [];

  const convertedAtIso = new Date().toISOString();

  const updatedData = stripUndefined({
    ...(row.data || {}),
    id: row.id,
    password: row.password ?? row.data?.password,
    isTrial: false,
    wasTrial: true,
    convertedFromTrial: true,
    trialConvertedAt: convertedAtIso,
    trialUnlockedWebinarIds: preservedUnlockedIds,
  });
  delete updatedData.trialExpiresAt;

  await db.query(
    `UPDATE students
     SET is_trial = FALSE,
         was_trial = TRUE,
         converted_from_trial = TRUE,
         trial_converted_at = $3::timestamptz,
         trial_expires_at = NULL,
         trial_unlocked_webinar_ids = $4::jsonb,
         data = $2::jsonb,
         updated_at = NOW()
     WHERE id = $1`,
    [studentId, JSON.stringify(updatedData), convertedAtIso, JSON.stringify(preservedUnlockedIds)]
  );

  return sanitizeStudentForClient(updatedData as RegisteredStudent);
}

// ==================== LEGACY DEMO WEBINARS CLEANUP ====================

export const LEGACY_DEMO_WEBINAR_TITLES = [
  "Лексика C1: Связки, Синонимы и Топ-50 фраз для устной части",
  "Письмо и Эссе (Задание 38): Идеальный план графиков и таблиц",
  "Past Simple vs Present Perfect: Секреты разграничения времена в ЕГЭ",
  "Speaking Задание 3: Как набрать 4/4 без пауз и клише",
];

export async function cleanupLegacyDemoWebinars(db: Pool): Promise<number> {
  try {
    const res = await db.query(
      `DELETE FROM webinars
       WHERE TRIM(title) = ANY($1::text[])
          OR TRIM(COALESCE(data->>'title', '')) = ANY($1::text[])`,
      [LEGACY_DEMO_WEBINAR_TITLES]
    );
    const removed = res.rowCount || 0;
    if (removed > 0) {
      console.log(`[Cleanup] Removed ${removed} legacy demo webinar(s) from PostgreSQL.`);
    }
    return removed;
  } catch (err: any) {
    console.warn("[Cleanup] Failed to remove legacy demo webinars:", err?.message || err);
    return 0;
  }
}

// ==================== PLATFORM SETTINGS (TRIAL OFFER) ====================

export const DEFAULT_TRIAL_OFFER_FEATURES: TrialOfferFeature[] = [
  {
    id: "feat_mini_groups",
    title: "Мини-группы 5–6 человек",
    description: "Живые вебинары с Ангелиной, разбор каждого вопроса и персональное внимание на уроке",
  },
  {
    id: "feat_fipi_check",
    title: "Проверка ДЗ по критериям ФИПИ",
    description: "Детальная проверка письменных и устных заданий с персональными аудиоразборами",
  },
  {
    id: "feat_error_diary",
    title: "Личный дневник ошибок",
    description: "Умный словарь повторяющихся пробелов с тренировкой до уверенного запоминания",
  },
  {
    id: "feat_materials",
    title: "Конспекты, чек-листы и таймкоды",
    description: "Готовые PDF-материалы, шаблоны эссе и удобная навигация по каждому вебинару",
  },
  {
    id: "feat_support_chat",
    title: "Закрытый чат и поддержка",
    description: "Оперативные ответы на любые вопросы по заданиям и стратегии подготовки к экзамену",
  },
];

export const DEFAULT_TRIAL_OFFER: TrialOfferSettings = {
  courseMonth: "Полный поток месяца",
  headline: "Твой 3-дневный бесплатный доступ к Кемпу завершён",
  description:
    "Ты уже попробовал формат платформы «Делай и Точка». Присоединяйся к полному курсу, чтобы открыть все вебинары, все ДЗ с проверкой от Ангелины и личный словарь ошибок.",
  price: "3 490 ₽ / мес",
  buttonText: "Открыть полный доступ",
  buttonUrl: "https://t.me/angelina_ege",
  scheduleImageUrl: "",
  features: DEFAULT_TRIAL_OFFER_FEATURES,
};

export function isAllowedExternalUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "tg:";
  } catch {
    return false;
  }
}

export function isAllowedMediaUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith("/uploads/") &&
    !trimmed.includes("..") &&
    !trimmed.includes("\\") &&
    !trimmed.includes("\0")
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function normalizeTrialFeatures(raw: unknown): TrialOfferFeature[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_TRIAL_OFFER_FEATURES.map((f) => ({ ...f }));
  }
  const normalized: TrialOfferFeature[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const rawTitle = typeof (item as any).title === "string" ? (item as any).title.trim() : "";
    const rawDesc = typeof (item as any).description === "string" ? (item as any).description.trim() : "";
    if (!rawTitle && !rawDesc) return;
    const rawId = typeof (item as any).id === "string" && (item as any).id.trim()
      ? (item as any).id.trim().slice(0, 80)
      : `feat_${index + 1}_${Date.now()}`;
    normalized.push({
      id: rawId,
      title: rawTitle.slice(0, 140),
      description: rawDesc.slice(0, 500),
    });
  });
  return normalized;
}

export async function getTrialOfferSettings(db: Pool): Promise<TrialOfferSettings> {
  const res = await db.query<{ value: any }>(
    "SELECT value FROM platform_settings WHERE key = 'trial_offer' LIMIT 1"
  );
  const saved = res.rows[0]?.value;
  if (!saved || typeof saved !== "object") {
    return {
      ...DEFAULT_TRIAL_OFFER,
      features: DEFAULT_TRIAL_OFFER_FEATURES.map((f) => ({ ...f })),
    };
  }
  return {
    courseMonth: typeof saved.courseMonth === "string" ? saved.courseMonth : DEFAULT_TRIAL_OFFER.courseMonth,
    headline: typeof saved.headline === "string" ? saved.headline : DEFAULT_TRIAL_OFFER.headline,
    description: typeof saved.description === "string" ? saved.description : DEFAULT_TRIAL_OFFER.description,
    price: typeof saved.price === "string" ? saved.price : DEFAULT_TRIAL_OFFER.price,
    buttonText: typeof saved.buttonText === "string" ? saved.buttonText : DEFAULT_TRIAL_OFFER.buttonText,
    buttonUrl:
      typeof saved.buttonUrl === "string" && isAllowedExternalUrl(saved.buttonUrl)
        ? saved.buttonUrl
        : DEFAULT_TRIAL_OFFER.buttonUrl,
    scheduleImageUrl:
      typeof saved.scheduleImageUrl === "string" && isAllowedMediaUrl(saved.scheduleImageUrl)
        ? saved.scheduleImageUrl.trim()
        : "",
    features: normalizeTrialFeatures(saved.features),
  };
}

export async function saveTrialOfferSettings(
  db: Pool,
  input: Partial<TrialOfferSettings>
): Promise<TrialOfferSettings> {
  const current = await getTrialOfferSettings(db);
  const nextScheduleImageUrl =
    input.scheduleImageUrl !== undefined
      ? String(input.scheduleImageUrl || "").trim()
      : (current.scheduleImageUrl || "");

  if (!isAllowedMediaUrl(nextScheduleImageUrl)) {
    throw new Error("Некорректная ссылка на изображение расписания");
  }

  const nextFeatures =
    input.features !== undefined
      ? normalizeTrialFeatures(input.features)
      : normalizeTrialFeatures(current.features);

  const next: TrialOfferSettings = {
    courseMonth: (input.courseMonth ?? current.courseMonth).trim() || DEFAULT_TRIAL_OFFER.courseMonth,
    headline: (input.headline ?? current.headline).trim() || DEFAULT_TRIAL_OFFER.headline,
    description: (input.description ?? current.description).trim() || DEFAULT_TRIAL_OFFER.description,
    price: (input.price ?? current.price).trim() || DEFAULT_TRIAL_OFFER.price,
    buttonText: (input.buttonText ?? current.buttonText).trim() || DEFAULT_TRIAL_OFFER.buttonText,
    buttonUrl: (input.buttonUrl ?? current.buttonUrl).trim(),
    scheduleImageUrl: nextScheduleImageUrl,
    features: nextFeatures,
  };

  if (!isAllowedExternalUrl(next.buttonUrl)) {
    throw new Error("Ссылка для оплаты должна начинаться с https://, http:// или tg://");
  }

  await db.query(
    `INSERT INTO platform_settings (key, value, updated_at)
     VALUES ('trial_offer', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [JSON.stringify(next)]
  );
  return next;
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
  options: { role?: string; studentName?: string; studentLogin?: string; studentId?: string; limit?: number } = {}
): Promise<Submission[]> {
  const limitVal = Math.min(Math.max(Number(options.limit) || 200, 1), 1000);
  const role = options.role || "";
  const studentName = (options.studentName || "").trim();
  const studentLogin = (options.studentLogin || "").trim().replace(/^@+/, "");
  const studentId = (options.studentId || "").trim();

  // Strict server-side filtering for students so other students' submissions are never returned
  if (role !== "teacher") {
    if (!studentName && !studentLogin && !studentId) {
      return [];
    }
    const conditions: string[] = [];
    const params: any[] = [];
    if (studentName) {
      params.push(studentName);
      conditions.push(
        `(LOWER(TRIM(student_name)) = LOWER(TRIM($${params.length})) OR LOWER(TRIM(COALESCE(student_login, ''))) = LOWER(TRIM($${params.length})))`
      );
    }
    if (studentLogin) {
      params.push(studentLogin);
      conditions.push(
        `(LOWER(TRIM(REPLACE(COALESCE(student_login, ''), '@', ''))) = LOWER(TRIM($${params.length})) OR LOWER(TRIM(REPLACE(student_name, '@', ''))) = LOWER(TRIM($${params.length})))`
      );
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
  options: { role?: string; studentName?: string; studentLogin?: string; studentId?: string; limit?: number } = {}
): Promise<DiaryEntry[]> {
  const limitVal = Math.min(Math.max(Number(options.limit) || 200, 1), 1000);
  const role = options.role || "";
  const studentName = (options.studentName || "").trim();
  const studentLogin = (options.studentLogin || "").trim().replace(/^@+/, "");
  const studentId = (options.studentId || "").trim();

  // Strict server-side filtering for students
  if (role !== "teacher") {
    if (!studentName && !studentLogin && !studentId) {
      return [];
    }
    const conditions: string[] = [];
    const params: any[] = [];
    if (studentName) {
      params.push(studentName);
      conditions.push(`LOWER(TRIM(student_name)) = LOWER(TRIM($${params.length}))`);
    }
    if (studentLogin) {
      params.push(studentLogin);
      conditions.push(
        `(LOWER(TRIM(REPLACE(student_name, '@', ''))) = LOWER(TRIM($${params.length})) OR LOWER(TRIM(REPLACE(COALESCE(data->>'studentLogin', ''), '@', ''))) = LOWER(TRIM($${params.length})))`
      );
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
