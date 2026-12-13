import express from "express";
import path from "path";
import fs from "fs";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { initializeApp, getApps } from "firebase/app";
import { initializeFirestore, doc, getDoc } from "firebase/firestore";
import {
  initPostgres,
  getPgPool,
  getPostgresStatus,
  isPostgresConfigured,
  listStudents,
  upsertStudent,
  mergeUpdateStudent,
  deleteStudent,
  listWebinars,
  upsertWebinar,
  mergeUpdateWebinar,
  deleteWebinar,
  listHomeworks,
  upsertHomework,
  deleteHomework,
  listSubmissions,
  upsertSubmission,
  mergeUpdateSubmission,
  deleteSubmission,
  deleteSubmissionsForHomework,
  listDiaryEntries,
  upsertDiaryEntry,
  mergeUpdateDiaryEntry,
  deleteDiaryEntry,
  listNotifications,
  upsertNotification,
  markNotificationRead,
  deleteNotification,
  upsertUploadedFile,
  getUploadedFileByName,
  DEFAULT_TRIAL_OFFER,
  getTrialOfferSettings,
  saveTrialOfferSettings,
  registerTrialStudent,
  authenticateStudent,
  unlockTrialWebinar,
  convertTrialStudentToFull,
  cleanupLegacyDemoWebinars,
} from "./server/postgres";
import { migrateFirestoreToPostgres, runAutoMigrationIfEmpty } from "./server/migrateFromFirestore";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Allow large payloads (>= 25 MB; 50 MB covers base64 inflation for 25+ MB .m4a recordings)
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB limit
  },
});

// Uploads directory configuration for storing files (PDFs, docs, homework materials)
const uploadsDir = path.join(process.cwd(), "public", "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Initialize Firestore for persistent media storage and auto-recovery across container restarts
let dbFirestore: any = null;
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    const fbConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    const fbApp = !getApps().length
      ? initializeApp({
          apiKey: fbConfig.apiKey,
          authDomain: fbConfig.authDomain,
          projectId: fbConfig.projectId,
          storageBucket: fbConfig.storageBucket,
          messagingSenderId: fbConfig.messagingSenderId,
          appId: fbConfig.appId,
        })
      : getApps()[0];

    dbFirestore = initializeFirestore(
      fbApp,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      fbConfig.firestoreDatabaseId || "(default)"
    );
    console.log("[Storage] Firestore initialized for permanent media backup.");
  }
} catch (fbInitErr) {
  console.warn("[Storage] Could not initialize Firestore for backup:", fbInitErr);
}

// Helper to get MIME type from file extension
function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".mp3": "audio/mp3",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".aac": "audio/aac",
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
  };
  return map[ext] || "application/octet-stream";
}

// Stream local file with HTTP 206 Partial Content (Range header) for audio seeking and fast playback
function serveLocalFile(filePath: string, req: express.Request, res: express.Response) {
  try {
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const contentType = getMimeType(filePath);
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const partialStart = parts[0];
      const partialEnd = parts[1];

      const start = parseInt(partialStart, 10);
      const end = partialEnd ? parseInt(partialEnd, 10) : total - 1;
      const chunkSize = end - start + 1;

      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunkSize,
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      });

      const fileStream = fs.createReadStream(filePath, { start, end });
      fileStream.pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": total,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      fs.createReadStream(filePath).pipe(res);
    }
  } catch (err: any) {
    console.error("Error serving local file:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Ошибка отдачи файла" });
    }
  }
}

// Persist uploaded file to PostgreSQL (never mutates Firebase Firestore)
async function persistFileToPostgres(
  uniqueFileName: string,
  originalName: string,
  base64Data: string,
  bufferLength: number
) {
  const db = getPgPool();
  if (!db) return;
  try {
    const sanitizedId = uniqueFileName.replace(/[^a-zA-Z0-9_\-]/g, "_");
    const mimeType = getMimeType(uniqueFileName);
    await upsertUploadedFile(db, {
      id: sanitizedId,
      fileName: uniqueFileName,
      originalName,
      mimeType,
      sizeBytes: bufferLength,
      contentBase64: base64Data,
    });
    console.log(`[Storage] Persisted ${uniqueFileName} (${bufferLength} bytes) to PostgreSQL.`);
  } catch (persistErr) {
    console.warn(`[Storage] Failed to persist ${uniqueFileName} to PostgreSQL:`, persistErr);
  }
}

// Recover missing file from PostgreSQL first, then fall back read-only to Firestore if needed
async function recoverFileFromPostgres(uniqueFileName: string, targetPath: string): Promise<boolean> {
  const db = getPgPool();
  if (!db) return false;
  try {
    const fileRecord = await getUploadedFileByName(db, uniqueFileName);
    if (!fileRecord || !fileRecord.contentBase64) return false;
    const buffer = Buffer.from(fileRecord.contentBase64, "base64");
    await fs.promises.writeFile(targetPath, buffer);
    console.log(`[Auto-Recovery] Restored ${uniqueFileName} (${buffer.length} bytes) from PostgreSQL to disk.`);
    return true;
  } catch (err) {
    console.warn(`[Auto-Recovery] Error recovering ${uniqueFileName} from PostgreSQL:`, err);
    return false;
  }
}

// Auto-recover file from Firestore if missing from disk
async function recoverFileFromFirestore(uniqueFileName: string, targetPath: string): Promise<boolean> {
  if (!dbFirestore) return false;
  try {
    const sanitizedId = uniqueFileName.replace(/[^a-zA-Z0-9_\-]/g, "_");
    const docSnap = await getDoc(doc(dbFirestore, "uploaded_files", sanitizedId));
    if (!docSnap.exists()) {
      return false;
    }

    const fileData = docSnap.data();
    let fullBase64 = "";

    if (fileData.isChunked && fileData.totalChunks) {
      const chunkPromises = [];
      for (let i = 0; i < fileData.totalChunks; i++) {
        chunkPromises.push(getDoc(doc(dbFirestore, "uploaded_files", `${sanitizedId}_chk_${i}`)));
      }
      const chunkDocs = await Promise.all(chunkPromises);
      fullBase64 = chunkDocs.map((c) => (c.exists() ? c.data().data : "")).join("");
    } else {
      fullBase64 = fileData.base64 || "";
    }

    if (!fullBase64) return false;

    const buffer = Buffer.from(fullBase64, "base64");
    await fs.promises.writeFile(targetPath, buffer);
    console.log(`[Auto-Recovery] Successfully restored missing file ${uniqueFileName} (${buffer.length} bytes) from Firestore to disk!`);
    return true;
  } catch (recErr: any) {
    if (recErr?.code === "resource-exhausted" || String(recErr?.message || "").includes("Quota")) {
      console.log(`[Auto-Recovery] Firestore read quota exhausted while recovering ${uniqueFileName}; skipping.`);
    } else {
      console.warn(`[Auto-Recovery] Error recovering ${uniqueFileName} from Firestore:`, recErr);
    }
    return false;
  }
}

// Serve uploaded files with auto-recovery from PostgreSQL (and read-only Firestore fallback) & Range streaming
app.get("/uploads/:fileName", async (req, res, next) => {
  const fileName = decodeURIComponent(req.params.fileName);
  const filePath = path.join(uploadsDir, path.basename(fileName));

  if (fs.existsSync(filePath)) {
    return serveLocalFile(filePath, req, res);
  }

  // 1. Try PostgreSQL backup first
  if (await recoverFileFromPostgres(fileName, filePath)) {
    if (fs.existsSync(filePath)) return serveLocalFile(filePath, req, res);
  }

  // 2. Fallback read-only recovery from legacy Firestore backup
  const recovered = await recoverFileFromFirestore(fileName, filePath);
  if (recovered && fs.existsSync(filePath)) {
    return serveLocalFile(filePath, req, res);
  }

  // File not found - return 404 JSON (NOT HTML fallback)
  return res.status(404).json({ error: "File not found", fileName });
});

// Helper: Persist uploaded buffer to disk + PostgreSQL
async function saveUploadedBuffer(originalName: string, buffer: Buffer) {
  const safeName = (originalName || "audio.m4a").replace(/[^a-zA-Z0-9._\-а-яА-ЯёЁ]/g, "_");
  const ext = path.extname(safeName) || ".bin";
  const baseWithoutExt = path.basename(safeName, ext);
  const uniqueFileName = `${Date.now()}_${baseWithoutExt.slice(0, 40)}${ext}`;
  const filePath = path.join(uploadsDir, uniqueFileName);

  let finalBuffer = buffer;

  // 1. Write to local disk cache
  await fs.promises.writeFile(filePath, finalBuffer);

  // If webm audio, fix missing Duration metadata via ffmpeg remux
  if (ext.toLowerCase() === ".webm") {
    try {
      const tmpPath = `${filePath}_fixed.webm`;
      const { execFileSync } = await import("child_process");
      execFileSync("ffmpeg", ["-y", "-i", filePath, "-c", "copy", tmpPath], { stdio: "ignore" });
      if (fs.existsSync(tmpPath)) {
        finalBuffer = await fs.promises.readFile(tmpPath);
        await fs.promises.writeFile(filePath, finalBuffer);
        fs.unlinkSync(tmpPath);
        console.log(`[Upload] Remuxed webm audio ${uniqueFileName} with proper duration metadata.`);
      }
    } catch (remuxErr) {
      console.warn("[Upload] Could not remux webm file:", remuxErr);
    }
  }

  // 2. Persist to PostgreSQL for durability across container restarts
  const finalBase64 = finalBuffer.toString("base64");
  await persistFileToPostgres(uniqueFileName, originalName || uniqueFileName, finalBase64, finalBuffer.length);

  const publicUrl = `/uploads/${encodeURIComponent(uniqueFileName)}`;
  return {
    success: true,
    url: publicUrl,
    fileName: originalName || uniqueFileName,
    sizeBytes: finalBuffer.length,
    size: (finalBuffer.length / (1024 * 1024)).toFixed(1) + " МБ",
  };
}

// Shared upload handler supporting both multipart/form-data (multer) and JSON base64
async function handleFileUploadRequest(req: express.Request, res: express.Response) {
  try {
    const uploadedFiles = (req as any).files as Express.Multer.File[] | undefined;
    const multipartFile = uploadedFiles?.[0] || (req as any).file;

    if (multipartFile && multipartFile.buffer) {
      const rawName = (req.body?.fileName as string) || multipartFile.originalname || "voice.m4a";
      const result = await saveUploadedBuffer(rawName, multipartFile.buffer);
      return res.json(result);
    }

    const { fileName, base64 } = req.body || {};
    if (!base64 || typeof base64 !== "string") {
      return res.status(400).json({ success: false, error: "Нет данных файла для загрузки" });
    }

    const base64Data = base64.includes("base64,") ? base64.split("base64,")[1] : base64;
    const buffer = Buffer.from(base64Data, "base64");
    const result = await saveUploadedBuffer(fileName || "material.pdf", buffer);
    return res.json(result);
  } catch (err: any) {
    console.error("Upload file error:", err);
    return res.status(500).json({ success: false, error: "Ошибка сохранения файла", details: err.message });
  }
}

// Primary upload endpoint (multipart or JSON) & legacy /api/upload-file alias
app.post("/api/upload", uploadMiddleware.any(), handleFileUploadRequest);
app.post("/api/upload-file", uploadMiddleware.any(), handleFileUploadRequest);

// Clean JSON error handler for Multer / JSON body limit errors
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err?.code === "LIMIT_FILE_SIZE" || err?.type === "entity.too.large" || err?.status === 413) {
    return res.status(413).json({
      success: false,
      error: "Файл слишком большой. Максимальный размер — 50 МБ.",
    });
  }
  if (err && err.name === "MulterError") {
    return res.status(400).json({
      success: false,
      error: `Ошибка загрузки файла: ${err.message}`,
    });
  }
  next(err);
});

// Explicit download endpoint with auto-recovery
app.get("/api/download/:fileName", async (req, res) => {
  const decodedFileName = decodeURIComponent(req.params.fileName);
  const filePath = path.join(uploadsDir, path.basename(decodedFileName));

  if (!fs.existsSync(filePath)) {
    const fromPg = await recoverFileFromPostgres(decodedFileName, filePath);
    if (!fromPg) {
      await recoverFileFromFirestore(decodedFileName, filePath);
    }
  }

  if (fs.existsSync(filePath)) {
    const downloadName = (req.query.name as string) || decodedFileName;
    res.download(filePath, downloadName);
  } else {
    res.status(404).json({ error: "Файл не найден" });
  }
});

// Initialize Gemini client server-side lazily / safely
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Helper: Ensure PostgreSQL pool is available for API routes
async function requirePgPool(res: express.Response) {
  let db = getPgPool();
  if (!db && isPostgresConfigured()) {
    db = await initPostgres();
  }
  if (!db) {
    res.status(503).json({
      error: "PostgreSQL не подключён. Проверьте переменную окружения DATABASE_URL.",
      code: "POSTGRES_UNAVAILABLE",
      status: getPostgresStatus(),
    });
    return null;
  }
  return db;
}

// API Health Check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    postgres: getPostgresStatus(),
  });
});

// PostgreSQL Status & Row Counts
app.get("/api/db/status", async (req, res) => {
  const status = getPostgresStatus();
  const db = getPgPool();
  if (!db) {
    return res.json({ ...status, counts: null });
  }
  try {
    const [students, webinars, homeworks, submissions, diary, notifications, uploadedFiles] =
      await Promise.all([
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM students"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM webinars"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM homeworks"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM submissions"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM diary"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM notifications"),
        db.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM uploaded_files"),
      ]);
    return res.json({
      ...status,
      counts: {
        students: parseInt(students.rows[0]?.cnt || "0", 10),
        webinars: parseInt(webinars.rows[0]?.cnt || "0", 10),
        homeworks: parseInt(homeworks.rows[0]?.cnt || "0", 10),
        submissions: parseInt(submissions.rows[0]?.cnt || "0", 10),
        diary: parseInt(diary.rows[0]?.cnt || "0", 10),
        notifications: parseInt(notifications.rows[0]?.cnt || "0", 10),
        uploaded_files: parseInt(uploadedFiles.rows[0]?.cnt || "0", 10),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ ...status, error: err?.message });
  }
});

// Manual Read-Only Migration Trigger from Firebase Firestore -> PostgreSQL
app.post("/api/admin/migrate-from-firebase", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const report = await migrateFirestoreToPostgres(dbFirestore, db);
    return res.json(report);
  } catch (err: any) {
    console.error("[Migration] Manual migration endpoint error:", err);
    return res.status(500).json({
      ok: false,
      quotaExceeded: false,
      reason: err?.message || "Ошибка переноса данных",
    });
  }
});

// ==================== REST API: STUDENTS ====================
app.get("/api/db/students", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const items = await listStudents(db);
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/students error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/students", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const student = req.body;
    if (!student || typeof student.id !== "string" || !student.id.trim()) {
      return res.status(400).json({ error: "Invalid student payload" });
    }
    const saved = await upsertStudent(db, student);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/students error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.patch("/api/db/students/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const saved = await mergeUpdateStudent(db, req.params.id, req.body || {});
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("PATCH /api/db/students/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/students/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteStudent(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/students/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// ==================== TRIAL / CAMP & PLATFORM SETTINGS ====================

app.get("/api/settings/trial-offer", async (req, res) => {
  let db = getPgPool();
  if (!db && isPostgresConfigured()) {
    db = await initPostgres();
  }
  if (!db) {
    return res.json({ settings: DEFAULT_TRIAL_OFFER });
  }
  try {
    const settings = await getTrialOfferSettings(db);
    return res.json({ settings });
  } catch (err: any) {
    console.error("GET /api/settings/trial-offer error:", err);
    return res.json({ settings: DEFAULT_TRIAL_OFFER });
  }
});

app.put("/api/settings/trial-offer", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const settings = await saveTrialOfferSettings(db, req.body || {});
    return res.json({ settings });
  } catch (err: any) {
    console.error("PUT /api/settings/trial-offer error:", err);
    const msg = err?.message || "Ошибка сохранения настроек оффера";
    const status = msg.includes("Ссылка") || msg.includes("изображение") ? 400 : 500;
    return res.status(status).json({ error: msg });
  }
});

app.post("/api/trial/register", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const login = typeof req.body?.login === "string" ? req.body.login : (typeof req.body?.name === "string" ? req.body.name : "");
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = await registerTrialStudent(db, login, password);
    if (result.error || !result.student) {
      return res.status(result.status || 400).json({
        error: result.error || "Ошибка регистрации",
        code: result.code,
      });
    }
    return res.status(201).json({ item: result.student });
  } catch (err: any) {
    console.error("POST /api/trial/register error:", err);
    return res.status(500).json({ error: err?.message || "Ошибка регистрации в Кемп" });
  }
});

app.post("/api/trial/login", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const login = typeof req.body?.login === "string" ? req.body.login : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = await authenticateStudent(db, login, password);
    if (result.error || !result.student) {
      return res.status(result.status || 401).json({ error: result.error || "Ошибка входа" });
    }
    return res.json({ item: result.student });
  } catch (err: any) {
    console.error("POST /api/trial/login error:", err);
    return res.status(500).json({ error: err?.message || "Ошибка авторизации" });
  }
});

app.post("/api/trial/unlock-webinar", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const studentId = typeof req.body?.studentId === "string" ? req.body.studentId.trim() : "";
    const webinarId = typeof req.body?.webinarId === "string" ? req.body.webinarId.trim() : "";
    if (!studentId || !webinarId) {
      return res.status(400).json({ error: "Не указан ученик или урок." });
    }
    const result = await unlockTrialWebinar(db, studentId, webinarId);
    if (result.error || !result.student) {
      return res.status(result.status || 403).json({
        error: result.error || "Не удалось открыть урок",
        code: result.code,
      });
    }
    return res.json({ item: result.student, alreadyUnlocked: Boolean(result.alreadyUnlocked) });
  } catch (err: any) {
    console.error("POST /api/trial/unlock-webinar error:", err);
    return res.status(500).json({ error: err?.message || "Ошибка открытия урока" });
  }
});

app.post("/api/trial/convert-to-full", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const studentId = typeof req.body?.studentId === "string" ? req.body.studentId.trim() : "";
    if (!studentId) {
      return res.status(400).json({ error: "Не указан ID ученика." });
    }
    const updated = await convertTrialStudentToFull(db, studentId);
    if (!updated) {
      return res.status(404).json({ error: "Ученик не найден." });
    }
    return res.json({ item: updated });
  } catch (err: any) {
    console.error("POST /api/trial/convert-to-full error:", err);
    return res.status(500).json({ error: err?.message || "Ошибка перевода на полный доступ" });
  }
});

// ==================== REST API: WEBINARS ====================
app.get("/api/db/webinars", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const items = await listWebinars(db);
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/webinars error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/webinars", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const webinar = req.body;
    if (!webinar || typeof webinar.id !== "string" || !webinar.id.trim()) {
      return res.status(400).json({ error: "Invalid webinar payload" });
    }
    const saved = await upsertWebinar(db, webinar);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/webinars error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.patch("/api/db/webinars/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const saved = await mergeUpdateWebinar(db, req.params.id, req.body || {});
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("PATCH /api/db/webinars/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/webinars/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteWebinar(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/webinars/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// ==================== REST API: HOMEWORKS ====================
app.get("/api/db/homeworks", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const items = await listHomeworks(db);
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/homeworks error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/homeworks", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const hw = req.body;
    if (!hw || typeof hw.id !== "string" || !hw.id.trim()) {
      return res.status(400).json({ error: "Invalid homework payload" });
    }
    const saved = await upsertHomework(db, hw);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/homeworks error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.put("/api/db/homeworks/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const saved = await upsertHomework(db, { ...(req.body || {}), id: req.params.id });
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("PUT /api/db/homeworks/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/homeworks/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteHomework(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/homeworks/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// ==================== REST API: SUBMISSIONS (Server-side filtered) ====================
app.get("/api/db/submissions", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const role = typeof req.query.role === "string" ? req.query.role : undefined;
    const studentName = typeof req.query.studentName === "string" ? req.query.studentName : undefined;
    const studentLogin = typeof req.query.studentLogin === "string" ? req.query.studentLogin : undefined;
    const studentId = typeof req.query.studentId === "string" ? req.query.studentId : undefined;
    const limit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 200;
    const items = await listSubmissions(db, { role, studentName, studentLogin, studentId, limit });
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/submissions error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/submissions", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const sub = req.body;
    if (!sub || typeof sub.id !== "string" || !sub.id.trim()) {
      return res.status(400).json({ error: "Invalid submission payload" });
    }
    const saved = await upsertSubmission(db, sub);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/submissions error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.patch("/api/db/submissions/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const saved = await mergeUpdateSubmission(db, req.params.id, req.body || {});
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("PATCH /api/db/submissions/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/submissions/by-homework/:homeworkId", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteSubmissionsForHomework(db, req.params.homeworkId);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/submissions/by-homework/:homeworkId error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/submissions/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteSubmission(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/submissions/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// ==================== REST API: DIARY (Server-side filtered) ====================
app.get("/api/db/diary", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const role = typeof req.query.role === "string" ? req.query.role : undefined;
    const studentName = typeof req.query.studentName === "string" ? req.query.studentName : undefined;
    const studentLogin = typeof req.query.studentLogin === "string" ? req.query.studentLogin : undefined;
    const studentId = typeof req.query.studentId === "string" ? req.query.studentId : undefined;
    const limit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 200;
    const items = await listDiaryEntries(db, { role, studentName, studentLogin, studentId, limit });
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/diary error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/diary", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const entry = req.body;
    if (!entry || typeof entry.id !== "string" || !entry.id.trim()) {
      return res.status(400).json({ error: "Invalid diary payload" });
    }
    const saved = await upsertDiaryEntry(db, entry);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/diary error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.patch("/api/db/diary/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const saved = await mergeUpdateDiaryEntry(db, req.params.id, req.body || {});
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("PATCH /api/db/diary/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/diary/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteDiaryEntry(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/diary/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// ==================== REST API: NOTIFICATIONS ====================
app.get("/api/db/notifications", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const items = await listNotifications(db);
    return res.json({ items });
  } catch (err: any) {
    console.error("GET /api/db/notifications error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.post("/api/db/notifications", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    const notif = req.body;
    if (!notif || typeof notif.id !== "string" || !notif.id.trim()) {
      return res.status(400).json({ error: "Invalid notification payload" });
    }
    const saved = await upsertNotification(db, notif);
    return res.json({ item: saved });
  } catch (err: any) {
    console.error("POST /api/db/notifications error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.patch("/api/db/notifications/:id/read", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await markNotificationRead(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("PATCH /api/db/notifications/:id/read error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

app.delete("/api/db/notifications/:id", async (req, res) => {
  const db = await requirePgPool(res);
  if (!db) return;
  try {
    await deleteNotification(db, req.params.id);
    return res.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/db/notifications/:id error:", err);
    return res.status(500).json({ error: err?.message || "Database error" });
  }
});

// PIN Verification Endpoint for Admin
app.post("/api/verify-pin", (req, res) => {
  const { pin } = req.body;
  const adminPin = process.env.ADMIN_PIN || "qwerty12345";
  if (pin && pin === adminPin) {
    return res.json({ success: true });
  }
  return res.json({ success: false, error: "Неверный ПИН-код" });
});

// AI Essay Pre-check endpoint for students
app.post("/api/ai-essay-review", async (req, res) => {
  try {
    const { topic, essayText } = req.body;
    if (!essayText) {
      return res.status(400).json({ error: "Текст эссе не предоставлен" });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        success: true,
        aiGenerated: false,
        feedback: "ИИ готов к работе при наличии GEMINI_API_KEY. Работа отправлена Ангелине на личную проверку!",
      });
    }

    const prompt = `Ты — опытный эксперт ЕГЭ по английскому/русскому языку на платформе «Делай и Точка».
Проведи быстрый предварительный экспресс-анализ письменной работы ученика перед финальной проверкой преподавателем Ангелиной.

Тема/Задание: "${topic || "Эссе/Письмо ФИПИ"}"
Текст работы ученика:
"""
${essayText}
"""

Дай конструктивную, подбадривающую обратную связь по 3 пунктам на русском языке:
1. Сильные стороны работы (2-3 пункта)
2. На что обратить внимание (структура, вводные слова, грамматика/лексика)
3. Ориентировочный предварительный прогноз балла (из 14 баллов) с отметкой, что окончательный вердикт вынесет Ангелина.

Форматируй ответ понятно и доброжелательно, используй эмодзи.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
    });

    res.json({
      success: true,
      aiGenerated: true,
      feedback: response.text || "Предварительная ИИ-проверка завершена.",
    });
  } catch (err: any) {
    console.error("Gemini API Error:", err);
    res.status(500).json({ error: "Ошибка при вызове ИИ-проверки", details: err.message });
  }
});

// AI Assistant for Angelina (Teacher) to draft criteria comments
app.post("/api/ai-teacher-assistant", async (req, res) => {
  try {
    const { hwTitle, studentSubmission, criteriaScores } = req.body;

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        success: true,
        aiGenerated: false,
        suggestedComment: "Отличная работа! Все критерии ФИПИ учтены. Продолжай в том же духе!",
      });
    }

    const prompt = `Ты — ассистент преподавателя Ангелины в онлайн-школе «Делай и Точка».
Сформируй профессиональный, вежливый и детальный разбор работы ученика для отправки в Telegram Mini App.

Задание: "${hwTitle}"
Работа ученика: "${studentSubmission || "Письменный текст / Голосовой ответ"}"
Баллы по критериям: ${JSON.stringify(criteriaScores || { K1: 3, K2: 3, K3: 2, K4: 2 })}

Напиши персональный комментарий от лица Ангелины:
- Похвали за успехи
- Точечно укажи на ошибки (если есть)
- Дай конкретный совет по улучшению к следующему уроку.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
    });

    res.json({
      success: true,
      aiGenerated: true,
      suggestedComment: response.text || "Черновик комментария сформирован.",
    });
  } catch (err: any) {
    console.error("Gemini Assistant Error:", err);
    res.status(500).json({ error: "Ошибка формирования ответа ИИ", details: err.message });
  }
});

// Helper to extract duration and raw HTML from YouTube
async function getYouTubeDuration(url: string): Promise<{ durationStr: string; totalSeconds: number; html: string } | null> {
  if (!url || !url.includes('youtu')) return null;
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
      }
    });
    const html = await response.text();
    const match = html.match(/"lengthSeconds":"(\d+)"/);
    if (match && match[1]) {
      const totalSeconds = parseInt(match[1], 10);
      const h = Math.floor(totalSeconds / 3600);
      const m = Math.floor((totalSeconds % 3600) / 60);
      const s = totalSeconds % 60;
      const durationStr = h > 0 
        ? `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`
        : `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
      return { durationStr, totalSeconds, html };
    }
    return { durationStr: '', totalSeconds: 0, html };
  } catch {
    return null;
  }
}

// YouTube duration info parser
app.post("/api/yt-info", async (req, res) => {
  try {
    const { url } = req.body;
    const info = await getYouTubeDuration(url);
    if (info && info.durationStr) {
      return res.json({ success: true, duration: info.durationStr, seconds: info.totalSeconds });
    }
    res.json({ success: false });
  } catch (err) {
    res.json({ success: false });
  }
});

// AI Timecodes generator endpoint (Smart YouTube Subtitles & Duration Parsing with Browser Spoofing)
app.post("/api/ai-timecodes", async (req, res) => {
  try {
    const { title, description, duration, videoUrl } = req.body;
    const videoTitle = title || "Без названия";
    const videoDesc = description || "";
    const videoDuration = duration || "45:00";

    let transcriptContext = "";
    let exactDuration = "";

    // 1. Попытка вытянуть данные напрямую с YouTube
    if (videoUrl && (videoUrl.includes('youtube.com') || videoUrl.includes('youtu.be'))) {
      try {
        const ytData = await getYouTubeDuration(videoUrl);
        if (ytData) {
          if (ytData.durationStr) {
            exactDuration = ytData.durationStr;
          }
          const html = ytData.html;
          // Ищем скрытый JSON с треками субтитров
          const captionMatch = html.match(/"captionTracks":\s*(\[.*?\])/);
          if (captionMatch) {
            const tracks = JSON.parse(captionMatch[1]);
            // Ищем русскую дорожку (автоматическую или загруженную)
            const track = tracks.find((t: any) => t.languageCode === 'ru' || t.vssId === 'a.ru') || tracks[0];
            
            if (track && track.baseUrl) {
              const xmlRes = await fetch(track.baseUrl);
              const xml = await xmlRes.text();
              
              const regex = /<text start="([\d.]+)"[^>]*>(.*?)<\/text>/g;
              let match;
              let lines = [];
              while ((match = regex.exec(xml)) !== null) {
                const startSeconds = parseFloat(match[1]);
                const mm = Math.floor(startSeconds / 60).toString().padStart(2, '0');
                const ss = Math.floor(startSeconds % 60).toString().padStart(2, '0');
                const text = match[2].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
                lines.push(`[${mm}:${ss}] ${text}`);
              }
              // Увеличили объем забираемого текста для часовых вебинаров
              transcriptContext = lines.join(' ').substring(0, 70000);
            }
          }
        }
      } catch (e) {
        console.error("Ошибка при получении данных YouTube:", e);
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.json({
        exactDuration,
        timecodes: [
          { timeStr: "00:00", label: `Введение: ${videoTitle}` },
          { timeStr: "05:00", label: "Начало лекции" },
        ]
      });
    }

    let prompt = `Сгенерируй таймкоды для образовательного видео.
Название: "${videoTitle}".
Описание: "${videoDesc}".`;

    if (transcriptContext) {
      prompt += `\n\nВот точная расшифровка слов спикера с таймингами (по секундам):\n${transcriptContext}\n\nЗАДАЧА: На основе этого ТОЧНОГО текста спикера, выдели 5-8 логических глав.
СТРОГИЕ ПРАВИЛА:
1. Укажи ТОЧНОЕ время начала каждой главы из предоставленных субтитров.
2. НЕ выдумывай темы (например, не пиши "Проверка ДЗ", если этого нет в тексте). Опирайся ТОЛЬКО на то, о чем реально говорит спикер.
3. Названия глав должны быть короткими, емкими и отражать суть отрезка.`;
    } else {
      prompt += `\nДлительность: ${videoDuration}.\n\nЗАДАЧА: Разбей видео на 5-8 логических частей. (Субтитры недоступны, сделай логичное предположение на основе названия).`;
    }

    prompt += `\nВерни ТОЛЬКО валидный JSON массив объектов (без маркдауна, без блоков \`\`\`json).
Формат: [{"timeStr": "MM:SS", "label": "Название главы"}].
Первый таймкод всегда должен быть "00:00".`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const rawText = response.text || "";
    try {
      const parsed = JSON.parse(rawText);
      return res.json({
        timecodes: parsed,
        exactDuration: exactDuration
      });
    } catch (parseErr) {
      console.error("JSON parse error from Gemini response:", rawText);
      return res.status(500).json({ error: "Ошибка парсинга JSON" });
    }

  } catch (err: any) {
    console.error("AI Timecodes Error:", err);
    res.status(500).json({ error: "Ошибка сервера", details: err.message });
  }
});

// Never let unmatched /api/* routes fall through to Vite SPA HTML or Express default HTML 404
app.use("/api", (_req, res) => {
  return res.status(404).json({ error: "API route not found" });
});

function startServer() {
  const isProduction =
    process.env.NODE_ENV === "production" ||
    Boolean(
      process.argv[1] &&
        (process.argv[1].endsWith("server.cjs") || process.argv[1].endsWith("server.js"))
    );

  if (!isProduction) {
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      })
    );
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "API route not found" });
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on 0.0.0.0:${PORT}`);

    // Initialize PostgreSQL and run one-time read-only Firestore -> PostgreSQL migration
    // completely in the background so nothing ever blocks startup or Railway healthchecks.
    void (async () => {
      try {
        const pgPool = await initPostgres();
        await runAutoMigrationIfEmpty(dbFirestore, pgPool);
        if (pgPool) {
          await cleanupLegacyDemoWebinars(pgPool);
        }
      } catch (err: any) {
        console.warn("[Migration] Background auto-migration skipped safely:", err?.message || err);
      }
    })();
  });

  server.on("error", (err) => {
    console.error("[Server] HTTP server error:", err);
  });
}

startServer();
