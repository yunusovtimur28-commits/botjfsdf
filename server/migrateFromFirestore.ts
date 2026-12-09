import { collection, getDocs, Firestore } from "firebase/firestore";
import type { Pool } from "pg";
import {
  upsertStudent,
  upsertWebinar,
  upsertHomework,
  upsertSubmission,
  upsertDiaryEntry,
  upsertNotification,
  upsertUploadedFile,
  isStudentsTableEmpty,
  LEGACY_DEMO_WEBINAR_TITLES,
} from "./postgres";
import type {
  RegisteredStudent,
  Webinar,
  Homework,
  Submission,
  DiaryEntry,
  TGNotification,
} from "../src/types";

export interface TableMigrationStats {
  read: number;
  written: number;
  error?: string;
}

export interface MigrationReport {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  quotaExceeded: boolean;
  startedAt: string;
  finishedAt: string;
  tables: Record<string, TableMigrationStats>;
}

function isQuotaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  const code = String((err as any)?.code || "");
  return (
    code === "resource-exhausted" ||
    msg.includes("Quota") ||
    msg.includes("quota") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

/**
 * Strictly READ-ONLY migration from Firebase Firestore -> PostgreSQL.
 * Never modifies or deletes any documents in Firestore.
 * Uses idempotent INSERT ... ON CONFLICT (id) DO UPDATE in PostgreSQL.
 */
export async function migrateFirestoreToPostgres(
  dbFirestore: Firestore | null,
  pgPool: Pool | null
): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();
  const tables: Record<string, TableMigrationStats> = {
    students: { read: 0, written: 0 },
    webinars: { read: 0, written: 0 },
    homeworks: { read: 0, written: 0 },
    submissions: { read: 0, written: 0 },
    diary: { read: 0, written: 0 },
    notifications: { read: 0, written: 0 },
    uploaded_files: { read: 0, written: 0 },
  };

  if (!pgPool) {
    return {
      ok: false,
      quotaExceeded: false,
      reason: "PostgreSQL не подключён (проверьте переменную окружения DATABASE_URL).",
      startedAt,
      finishedAt: new Date().toISOString(),
      tables,
    };
  }

  if (!dbFirestore) {
    return {
      ok: false,
      quotaExceeded: false,
      reason: "Клиент Firebase Firestore не инициализирован (проверьте firebase-applet-config.json).",
      startedAt,
      finishedAt: new Date().toISOString(),
      tables,
    };
  }

  let quotaExceeded = false;

  const migrateSimpleCollection = async <T extends { id: string }>(
    colName: string,
    writer: (item: T) => Promise<unknown>
  ) => {
    try {
      const snap = await getDocs(collection(dbFirestore, colName));
      tables[colName].read = snap.docs.length;
      for (const docSnap of snap.docs) {
        const item = { ...(docSnap.data() as Record<string, any>), id: docSnap.id } as T;
        await writer(item);
        tables[colName].written += 1;
      }
    } catch (err: any) {
      const msg = String(err?.message || err);
      tables[colName].error = msg;
      if (isQuotaError(err)) {
        quotaExceeded = true;
        console.warn(`[Migration] Firestore quota exceeded while reading '${colName}': ${msg}`);
      } else {
        console.error(`[Migration] Error migrating '${colName}':`, err);
      }
    }
  };

  await migrateSimpleCollection<RegisteredStudent>("students", (s) => upsertStudent(pgPool, s));
  await migrateSimpleCollection<Webinar>("webinars", async (w) => {
    if (w?.title && LEGACY_DEMO_WEBINAR_TITLES.includes(w.title.trim())) {
      return;
    }
    return upsertWebinar(pgPool, w);
  });
  await migrateSimpleCollection<Homework>("homeworks", (h) => upsertHomework(pgPool, h));
  await migrateSimpleCollection<Submission>("submissions", (s) => upsertSubmission(pgPool, s));
  await migrateSimpleCollection<DiaryEntry>("diary", (d) => upsertDiaryEntry(pgPool, d));
  await migrateSimpleCollection<TGNotification>("notifications", (n) => upsertNotification(pgPool, n));

  // Migrate uploaded_files (reassembling chunked documents from the same single read snapshot)
  try {
    const filesSnap = await getDocs(collection(dbFirestore, "uploaded_files"));
    const docsById = new Map<string, Record<string, any>>();
    for (const d of filesSnap.docs) {
      docsById.set(d.id, d.data() as Record<string, any>);
    }

    const mainDocs = filesSnap.docs.filter((d) => !d.id.includes("_chk_"));
    tables.uploaded_files.read = mainDocs.length;

    for (const docSnap of mainDocs) {
      const data = docSnap.data() as Record<string, any>;
      const fileName = data.fileName;
      if (!fileName) continue;

      let fullBase64 = "";
      if (data.isChunked && data.totalChunks) {
        const parts: string[] = [];
        for (let i = 0; i < Number(data.totalChunks); i++) {
          const chunkData = docsById.get(`${docSnap.id}_chk_${i}`);
          parts.push(chunkData?.data || "");
        }
        fullBase64 = parts.join("");
      } else {
        fullBase64 = data.base64 || "";
      }

      if (!fullBase64) continue;

      await upsertUploadedFile(pgPool, {
        id: docSnap.id,
        fileName,
        originalName: data.originalName || fileName,
        mimeType: data.mimeType || "application/octet-stream",
        sizeBytes: Number(data.sizeBytes) || 0,
        contentBase64: fullBase64,
      });
      tables.uploaded_files.written += 1;
    }
  } catch (err: any) {
    const msg = String(err?.message || err);
    tables.uploaded_files.error = msg;
    if (isQuotaError(err)) {
      quotaExceeded = true;
      console.warn(`[Migration] Firestore quota exceeded while reading 'uploaded_files': ${msg}`);
    } else {
      console.error("[Migration] Error migrating 'uploaded_files':", err);
    }
  }

  const finishedAt = new Date().toISOString();
  const hasAnyError = Object.values(tables).some((t) => Boolean(t.error));
  const ok = !quotaExceeded && !hasAnyError;

  console.log("=========================================================");
  console.log("[Migration] Firestore (read-only) -> PostgreSQL Summary:");
  for (const [name, st] of Object.entries(tables)) {
    const errNote = st.error ? ` | ERROR: ${st.error}` : "";
    console.log(`  - ${name}: read=${st.read}, written=${st.written}${errNote}`);
  }
  console.log(`[Migration] Status: ${ok ? "SUCCESS" : quotaExceeded ? "QUOTA_EXCEEDED (server continues)" : "PARTIAL_ERROR"}`);
  console.log("=========================================================");

  return {
    ok,
    quotaExceeded,
    reason: quotaExceeded
      ? "Дневная квота Firestore исчерпана. Сервер продолжает работу; повторите перенос вручную после сброса квоты."
      : hasAnyError
      ? "Часть коллекций перенесена с ошибками — проверьте логи сервера."
      : undefined,
    startedAt,
    finishedAt,
    tables,
  };
}

/**
 * Runs automatic migration on server startup ONLY if `students` table in PostgreSQL is empty.
 * Never throws or crashes the server if Firestore quota is exceeded.
 */
export async function runAutoMigrationIfEmpty(
  dbFirestore: Firestore | null,
  pgPool: Pool | null
): Promise<MigrationReport | null> {
  if (!pgPool || !dbFirestore) return null;
  try {
    const empty = await isStudentsTableEmpty(pgPool);
    if (!empty) {
      console.log("[Migration] PostgreSQL 'students' table already populated. Skipping auto-migration.");
      return null;
    }
    console.log("[Migration] PostgreSQL 'students' table is empty. Starting automatic read-only migration from Firestore...");
    return await migrateFirestoreToPostgres(dbFirestore, pgPool);
  } catch (err: any) {
    console.warn("[Migration] Auto-migration failed safely without stopping server:", err?.message || err);
    return null;
  }
}
