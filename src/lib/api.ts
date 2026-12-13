import {
  Webinar,
  Homework,
  Submission,
  TGNotification,
  RegisteredStudent,
  DiaryEntry,
  TrialOfferSettings,
} from '../types';
import { uploadBase64ToServer } from './fileUpload';

export interface DbStatusResponse {
  configured: boolean;
  connected: boolean;
  lastError: string | null;
  counts: Record<string, number> | null;
}

export interface TableMigrationStats {
  read: number;
  written: number;
  error?: string;
}

export interface MigrationReport {
  ok: boolean;
  quotaExceeded: boolean;
  reason?: string;
  startedAt: string;
  finishedAt: string;
  tables: Record<string, TableMigrationStats>;
}

type ListenerEntry = {
  refresh: () => Promise<void>;
};

const channelListeners: Record<string, Set<ListenerEntry>> = {
  webinars: new Set(),
  homeworks: new Set(),
  submissions: new Set(),
  notifications: new Set(),
  students: new Set(),
  diary: new Set(),
};

function notifyChannel(channel: keyof typeof channelListeners) {
  channelListeners[channel].forEach((entry) => {
    entry.refresh().catch(() => {});
  });
}

export function refreshAllApiChannels() {
  (Object.keys(channelListeners) as Array<keyof typeof channelListeners>).forEach((ch) => {
    notifyChannel(ch);
  });
}

class ApiRequestError extends Error {
  status: number;
  code?: string;
  isFallbackable: boolean;

  constructor(
    message: string,
    opts: { status: number; code?: string; isFallbackable?: boolean }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = opts.status;
    this.code = opts.code;
    this.isFallbackable = Boolean(opts.isFallbackable);
  }
}

function logApiMutationError(label: string, err: unknown) {
  if (err instanceof ApiRequestError && err.isFallbackable) {
    console.warn(`${label} (local fallback):`, err.message);
    return;
  }
  console.error(`${label}:`, err);
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  let parsedBody: any = null;
  if (trimmed && !looksLikeHtml) {
    try {
      parsedBody = JSON.parse(trimmed);
    } catch {
      // non-JSON response
    }
  }

  if (!res.ok) {
    const code = typeof parsedBody?.code === 'string' ? parsedBody.code : undefined;
    const message =
      (typeof parsedBody?.error === 'string' && parsedBody.error) ||
      (looksLikeHtml
        ? `HTML response received for ${url} (HTTP ${res.status})`
        : `HTTP ${res.status}`);
    const isFallbackable =
      res.status === 503 ||
      code === 'POSTGRES_UNAVAILABLE' ||
      looksLikeHtml;
    throw new ApiRequestError(message, { status: res.status, code, isFallbackable });
  }

  if (looksLikeHtml || parsedBody === null) {
    throw new ApiRequestError(
      looksLikeHtml
        ? `API returned HTML instead of JSON for ${url}`
        : `Invalid or empty JSON response for ${url}`,
      { status: res.status, code: looksLikeHtml ? 'HTML_FALLBACK' : 'INVALID_JSON', isFallbackable: looksLikeHtml }
    );
  }

  return parsedBody as T;
}

function createPollingSubscription<T>(
  channel: keyof typeof channelListeners,
  fetcher: () => Promise<T>,
  callback: (data: T) => void,
  onError?: (err: Error) => void,
  pollIntervalMs: number = 30000
): () => void {
  let active = true;

  const refresh = async () => {
    if (!active) return;
    try {
      const data = await fetcher();
      if (active) callback(data);
    } catch (err: any) {
      if (active && onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  };

  const entry: ListenerEntry = { refresh };
  channelListeners[channel].add(entry);

  // Initial load
  refresh();

  // Gentle background polling while tab is visible
  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      refresh();
    }
  }, pollIntervalMs);

  return () => {
    active = false;
    window.clearInterval(timer);
    channelListeners[channel].delete(entry);
  };
}

// ==================== SANITIZATION HELPERS ====================
async function sanitizeLargeDataUrls(data: string, fileName?: string): Promise<string> {
  if (data && typeof data === 'string' && data.startsWith('data:')) {
    try {
      return await uploadBase64ToServer(data, fileName || 'file.pdf');
    } catch (err) {
      console.warn('Failed to sanitize large data URL:', err);
    }
  }
  return data;
}

export async function sanitizeWebinar(webinar: Webinar): Promise<Webinar> {
  if (!webinar.materials || webinar.materials.length === 0) return webinar;

  const sanitizedMaterials = await Promise.all(
    webinar.materials.map(async (mat) => {
      if (mat.url && mat.url.startsWith('data:')) {
        const cleanUrl = await sanitizeLargeDataUrls(mat.url, mat.name);
        return { ...mat, url: cleanUrl };
      }
      return mat;
    })
  );

  return { ...webinar, materials: sanitizedMaterials };
}

export async function sanitizeHomework(hw: Homework): Promise<Homework> {
  if (!hw.tasks || hw.tasks.length === 0) return hw;
  const sanitizedTasks = await Promise.all(
    hw.tasks.map(async (task) => {
      let taskFileLink = task.taskFileLink;
      if (taskFileLink && taskFileLink.startsWith('data:')) {
        taskFileLink = await sanitizeLargeDataUrls(taskFileLink, task.taskFileName || 'task_file.pdf');
      }

      let taskVideoUrl = task.taskVideoUrl;
      if (taskVideoUrl && taskVideoUrl.startsWith('data:')) {
        taskVideoUrl = await sanitizeLargeDataUrls(taskVideoUrl, 'task_video.mp4');
      }

      let taskImageUrls = task.taskImageUrls;
      if (taskImageUrls && taskImageUrls.length > 0) {
        taskImageUrls = await Promise.all(
          taskImageUrls.map(async (img, idx) => {
            if (img.startsWith('data:')) {
              return await sanitizeLargeDataUrls(img, `task_img_${idx}.png`);
            }
            return img;
          })
        );
      }

      let taskAudioUrl = task.taskAudioUrl;
      if (taskAudioUrl && taskAudioUrl.startsWith('data:')) {
        taskAudioUrl = await sanitizeLargeDataUrls(taskAudioUrl, 'task_audio.webm');
      }

      return {
        ...task,
        taskFileLink,
        taskVideoUrl,
        taskImageUrls,
        taskAudioUrl,
      };
    })
  );

  return { ...hw, tasks: sanitizedTasks };
}

// ==================== SUBSCRIPTIONS (HTTP + POLLING + POST-MUTATION REFRESH) ====================
export function subscribeWebinars(
  callback: (data: Webinar[]) => void,
  onError?: (err: Error) => void
) {
  return createPollingSubscription(
    'webinars',
    async () => {
      const res = await apiRequest<{ items: Webinar[] }>('/api/db/webinars');
      return res.items || [];
    },
    callback,
    onError,
    45000
  );
}

export function subscribeHomeworks(
  callback: (data: Homework[]) => void,
  onError?: (err: Error) => void
) {
  return createPollingSubscription(
    'homeworks',
    async () => {
      const res = await apiRequest<{ items: Homework[] }>('/api/db/homeworks');
      return res.items || [];
    },
    callback,
    onError,
    45000
  );
}

export function subscribeSubmissions(
  callback: (data: Submission[]) => void,
  onError?: (err: Error) => void,
  role?: string,
  studentName?: string,
  queryLimit: number = 150,
  studentId?: string,
  studentLogin?: string
) {
  return createPollingSubscription(
    'submissions',
    async () => {
      const params = new URLSearchParams();
      if (role) params.set('role', role);
      if (studentName) params.set('studentName', studentName);
      if (studentLogin) params.set('studentLogin', studentLogin);
      if (studentId) params.set('studentId', studentId);
      params.set('limit', String(queryLimit));
      const res = await apiRequest<{ items: Submission[] }>(`/api/db/submissions?${params.toString()}`);
      return res.items || [];
    },
    callback,
    onError,
    25000
  );
}

export function subscribeNotifications(
  callback: (data: TGNotification[]) => void,
  onError?: (err: Error) => void
) {
  return createPollingSubscription(
    'notifications',
    async () => {
      const res = await apiRequest<{ items: TGNotification[] }>('/api/db/notifications');
      return res.items || [];
    },
    callback,
    onError,
    30000
  );
}

export function subscribeStudents(
  callback: (data: RegisteredStudent[]) => void,
  onError?: (err: Error) => void
) {
  return createPollingSubscription(
    'students',
    async () => {
      const res = await apiRequest<{ items: RegisteredStudent[] }>('/api/db/students');
      return res.items || [];
    },
    callback,
    onError,
    45000
  );
}

export function subscribeDiaryEntries(
  callback: (data: DiaryEntry[]) => void,
  onError?: (err: Error) => void,
  role?: string,
  studentName?: string,
  queryLimit: number = 150,
  studentId?: string,
  studentLogin?: string
) {
  return createPollingSubscription(
    'diary',
    async () => {
      const params = new URLSearchParams();
      if (role) params.set('role', role);
      if (studentName) params.set('studentName', studentName);
      if (studentId) params.set('studentId', studentId);
      if (studentLogin) params.set('studentLogin', studentLogin);
      params.set('limit', String(queryLimit));
      const res = await apiRequest<{ items: DiaryEntry[] }>(`/api/db/diary?${params.toString()}`);
      return res.items || [];
    },
    callback,
    onError,
    30000
  );
}

// ==================== MUTATIONS (REST API -> POSTGRESQL) ====================
export async function dbAddWebinar(webinar: Webinar): Promise<Webinar> {
  try {
    const sanitized = await sanitizeWebinar(webinar);
    const res = await apiRequest<{ item: Webinar }>('/api/db/webinars', {
      method: 'POST',
      body: JSON.stringify(sanitized),
    });
    notifyChannel('webinars');
    return res.item || sanitized;
  } catch (e) {
    logApiMutationError('Error adding webinar via API', e);
    return webinar;
  }
}

export async function dbDeleteWebinar(webinarId: string) {
  if (!webinarId || !webinarId.trim()) return;
  try {
    await apiRequest(`/api/db/webinars/${encodeURIComponent(webinarId)}`, {
      method: 'DELETE',
    });
    notifyChannel('webinars');
  } catch (e) {
    logApiMutationError('Error deleting webinar via API', e);
  }
}

export async function dbUpdateWebinar(
  webinarId: string,
  updatedData: Partial<Webinar>
): Promise<Webinar | null> {
  if (!webinarId || !webinarId.trim()) return null;
  try {
    let sanitizedData = updatedData;
    if (updatedData.materials) {
      const tempWebinar = await sanitizeWebinar({
        id: webinarId,
        materials: updatedData.materials,
      } as Webinar);
      sanitizedData = { ...updatedData, materials: tempWebinar.materials };
    }
    const res = await apiRequest<{ item: Webinar }>(
      `/api/db/webinars/${encodeURIComponent(webinarId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(sanitizedData),
      }
    );
    notifyChannel('webinars');
    return res.item || (sanitizedData as Webinar);
  } catch (e) {
    logApiMutationError('Error updating webinar via API', e);
    return null;
  }
}

export async function dbAddHomework(hw: Homework): Promise<Homework> {
  try {
    const sanitized = await sanitizeHomework(hw);
    const res = await apiRequest<{ item: Homework }>('/api/db/homeworks', {
      method: 'POST',
      body: JSON.stringify({
        ...sanitized,
        createdAt: sanitized.createdAt || new Date().toISOString(),
      }),
    });
    notifyChannel('homeworks');
    return res.item || sanitized;
  } catch (e) {
    logApiMutationError('Error adding homework via API', e);
    return hw;
  }
}

export async function dbUpdateHomework(hw: Homework): Promise<Homework> {
  if (!hw?.id || !hw.id.trim()) return hw;
  try {
    const sanitized = await sanitizeHomework(hw);
    const res = await apiRequest<{ item: Homework }>(
      `/api/db/homeworks/${encodeURIComponent(sanitized.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(sanitized),
      }
    );
    notifyChannel('homeworks');
    return res.item || sanitized;
  } catch (e) {
    logApiMutationError('Error updating homework via API', e);
    return hw;
  }
}

export async function dbDeleteHomework(hwId: string) {
  if (!hwId || !hwId.trim()) return;
  try {
    await apiRequest(`/api/db/homeworks/${encodeURIComponent(hwId)}`, {
      method: 'DELETE',
    });
    notifyChannel('homeworks');
  } catch (e) {
    logApiMutationError('Error deleting homework via API', e);
  }
}

export async function dbAddSubmission(submission: Submission) {
  try {
    const res = await apiRequest<{ item: Submission }>('/api/db/submissions', {
      method: 'POST',
      body: JSON.stringify(submission),
    });
    notifyChannel('submissions');
    return res.item || submission;
  } catch (e) {
    console.error('Error adding submission via API:', e);
    throw e;
  }
}

export async function dbUpdateSubmission(
  submissionId: string,
  updatedData: Partial<Submission>
) {
  try {
    const res = await apiRequest<{ item: Submission }>(
      `/api/db/submissions/${encodeURIComponent(submissionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(updatedData),
      }
    );
    notifyChannel('submissions');
    return res.item;
  } catch (e) {
    console.error('Error updating submission via API:', e);
    throw e;
  }
}

export async function dbDeleteSubmission(submissionId: string) {
  if (!submissionId || !submissionId.trim()) return;
  try {
    await apiRequest(`/api/db/submissions/${encodeURIComponent(submissionId)}`, {
      method: 'DELETE',
    });
    notifyChannel('submissions');
  } catch (e) {
    logApiMutationError('Error deleting submission via API', e);
  }
}

export async function dbDeleteSubmissionsForHomework(hwId: string) {
  if (!hwId || !hwId.trim()) return;
  try {
    await apiRequest(`/api/db/submissions/by-homework/${encodeURIComponent(hwId)}`, {
      method: 'DELETE',
    });
    notifyChannel('submissions');
  } catch (e) {
    logApiMutationError('Error deleting homework submissions via API', e);
  }
}

export async function dbAddNotification(notification: TGNotification) {
  try {
    await apiRequest('/api/db/notifications', {
      method: 'POST',
      body: JSON.stringify(notification),
    });
    notifyChannel('notifications');
  } catch (e) {
    logApiMutationError('Error adding notification via API', e);
  }
}

export async function dbMarkNotificationRead(id: string) {
  if (!id || !id.trim()) return;
  try {
    await apiRequest(`/api/db/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
    notifyChannel('notifications');
  } catch (e) {
    logApiMutationError('Error marking notification read via API', e);
  }
}

export async function dbDeleteNotification(id: string) {
  if (!id || !id.trim()) return;
  try {
    await apiRequest(`/api/db/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    notifyChannel('notifications');
  } catch (e) {
    logApiMutationError('Error deleting notification via API', e);
  }
}

export async function dbAddStudent(student: RegisteredStudent) {
  try {
    await apiRequest('/api/db/students', {
      method: 'POST',
      body: JSON.stringify(student),
    });
    notifyChannel('students');
  } catch (e) {
    logApiMutationError('Error adding student via API', e);
  }
}

export async function dbDeleteStudent(studentId: string) {
  if (!studentId || !studentId.trim()) return;
  try {
    await apiRequest(`/api/db/students/${encodeURIComponent(studentId)}`, {
      method: 'DELETE',
    });
    notifyChannel('students');
  } catch (e) {
    logApiMutationError('Error deleting student via API', e);
  }
}

export async function dbUpdateStudent(
  studentId: string,
  updatedData: Partial<RegisteredStudent>
) {
  if (!studentId || !studentId.trim()) return;
  try {
    await apiRequest(`/api/db/students/${encodeURIComponent(studentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updatedData),
    });
    notifyChannel('students');
  } catch (e) {
    logApiMutationError('Error updating student via API', e);
  }
}

export async function dbAddDiaryEntry(entry: DiaryEntry) {
  try {
    await apiRequest('/api/db/diary', {
      method: 'POST',
      body: JSON.stringify(entry),
    });
    notifyChannel('diary');
  } catch (e) {
    logApiMutationError('Error saving diary entry via API', e);
  }
}

export async function dbUpdateDiaryEntry(
  entryId: string,
  updatedData: Partial<DiaryEntry>
) {
  if (!entryId || !entryId.trim()) return;
  try {
    await apiRequest(`/api/db/diary/${encodeURIComponent(entryId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updatedData),
    });
    notifyChannel('diary');
  } catch (e) {
    logApiMutationError('Error updating diary entry via API', e);
  }
}

export async function dbDeleteDiaryEntry(entryId: string) {
  if (!entryId || !entryId.trim()) return;
  try {
    await apiRequest(`/api/db/diary/${encodeURIComponent(entryId)}`, {
      method: 'DELETE',
    });
    notifyChannel('diary');
  } catch (e) {
    logApiMutationError('Error deleting diary entry via API', e);
  }
}

// ==================== ADMIN DB STATUS & MANUAL MIGRATION ====================
export async function fetchDbStatus(): Promise<DbStatusResponse> {
  return apiRequest<DbStatusResponse>('/api/db/status');
}

export async function triggerFirebaseMigration(): Promise<MigrationReport> {
  const report = await apiRequest<MigrationReport>('/api/admin/migrate-from-firebase', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  refreshAllApiChannels();
  return report;
}

// ==================== TRIAL / CAMP & PLATFORM SETTINGS ====================
export async function fetchTrialOfferSettings(): Promise<TrialOfferSettings> {
  const res = await apiRequest<{ settings: TrialOfferSettings }>('/api/settings/trial-offer');
  return res.settings;
}

export async function saveTrialOfferSettingsApi(
  settings: Partial<TrialOfferSettings>
): Promise<TrialOfferSettings> {
  const res = await apiRequest<{ settings: TrialOfferSettings }>('/api/settings/trial-offer', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  return res.settings;
}

export async function registerTrialStudentApi(
  login: string,
  password: string
): Promise<RegisteredStudent> {
  const res = await apiRequest<{ item: RegisteredStudent }>('/api/trial/register', {
    method: 'POST',
    body: JSON.stringify({ login, password }),
  });
  notifyChannel('students');
  return res.item;
}

export async function loginTrialStudentApi(
  login: string,
  password: string
): Promise<RegisteredStudent> {
  const res = await apiRequest<{ item: RegisteredStudent }>('/api/trial/login', {
    method: 'POST',
    body: JSON.stringify({ login, password }),
  });
  return res.item;
}

export async function unlockTrialWebinarApi(
  studentId: string,
  webinarId: string
): Promise<{ item: RegisteredStudent; alreadyUnlocked?: boolean }> {
  const res = await apiRequest<{ item: RegisteredStudent; alreadyUnlocked?: boolean }>(
    '/api/trial/unlock-webinar',
    {
      method: 'POST',
      body: JSON.stringify({ studentId, webinarId }),
    }
  );
  notifyChannel('students');
  return res;
}

export async function convertTrialStudentToFullApi(
  studentId: string
): Promise<RegisteredStudent> {
  const res = await apiRequest<{ item: RegisteredStudent }>('/api/trial/convert-to-full', {
    method: 'POST',
    body: JSON.stringify({ studentId }),
  });
  notifyChannel('students');
  return res.item;
}
