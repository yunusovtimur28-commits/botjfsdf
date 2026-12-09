/**
 * Utility for uploading files (PDFs, docs, audio, images) to the server
 * to avoid exceeding the Firestore document size limit (1,048,576 bytes).
 */

export function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return '';
  }

  // Detect iOS Safari or Safari on macOS to prefer mp4/aac
  const isSafariOrIos =
    /^((?!chrome|android).)*safari/i.test(navigator.userAgent) ||
    /iPad|iPhone|iPod/.test(navigator.userAgent);

  const candidates = isSafariOrIos
    ? ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];

  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export async function uploadBase64ToServer(base64: string, fileName: string): Promise<string> {
  if (!base64 || !base64.startsWith('data:')) {
    return base64;
  }

  try {
    const res = await fetch('/api/upload-file', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: fileName || 'file.pdf',
        base64,
      }),
    });

    if (!res.ok) {
      throw new Error(`Upload failed with status: ${res.status}`);
    }

    const data = await res.json();
    if (data.success && data.url) {
      return data.url;
    }
  } catch (err) {
    console.warn('Failed to upload file to server, falling back:', err);
  }

  return base64;
}

export async function uploadBlobWithBase64(blob: Blob, fileName: string): Promise<{ url: string; base64: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string) || '';
      if (!base64) return resolve({ url: '', base64: '' });
      try {
        const url = await uploadBase64ToServer(base64, fileName);
        resolve({ url: url || base64, base64 });
      } catch (err) {
        console.warn('Failed to upload blob with base64:', err);
        resolve({ url: base64, base64 });
      }
    };
    reader.onerror = () => resolve({ url: '', base64: '' });
    reader.readAsDataURL(blob);
  });
}

/**
 * Strict multipart upload for student voice recordings & audio files.
 * Uploads directly to /api/upload and returns only the persistent server URL.
 * Throws on any failure (never silently falls back to blob: or data: base64).
 */
export async function uploadAudioToServer(
  blobOrFile: Blob | File,
  fileName: string
): Promise<{ url: string; fileName: string; size: string }> {
  if (!blobOrFile || blobOrFile.size === 0) {
    throw new Error('Запись пустая (0 байт). Проверьте микрофон и попробуйте снова.');
  }

  const finalName = fileName || (blobOrFile instanceof File ? blobOrFile.name : `voice_${Date.now()}.m4a`);
  const formData = new FormData();
  formData.append('file', blobOrFile, finalName);
  formData.append('fileName', finalName);

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON response
  }

  if (!res.ok || !data?.success || !data?.url) {
    const serverMsg = data?.error || `Ошибка сервера (HTTP ${res.status})`;
    throw new Error(serverMsg);
  }

  if (typeof data.url !== 'string' || data.url.startsWith('blob:') || data.url.startsWith('data:')) {
    throw new Error('Сервер вернул некорректную ссылку на аудиофайл.');
  }

  return {
    url: data.url,
    fileName: data.fileName || finalName,
    size: data.size || `${(blobOrFile.size / (1024 * 1024)).toFixed(1)} МБ`,
  };
}

/**
 * Strict multipart upload for images (e.g., Camp schedule poster) via POST /api/upload.
 * Returns persistent /uploads/... URL and throws on invalid type or server errors.
 */
export async function uploadImageToServer(
  file: File
): Promise<{ url: string; fileName: string; size: string }> {
  if (!file || file.size === 0) {
    throw new Error('Выбранный файл пустой.');
  }

  const isImageMime = file.type.startsWith('image/');
  const isImageExt = /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(file.name);
  if (!isImageMime && !isImageExt) {
    throw new Error('Пожалуйста, выберите изображение (PNG, JPG, WebP или GIF).');
  }

  if (file.size > 50 * 1024 * 1024) {
    throw new Error('Изображение слишком большое. Максимальный размер — 50 МБ.');
  }

  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('fileName', file.name);

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON response
  }

  if (!res.ok || !data?.success || !data?.url) {
    const serverMsg = data?.error || `Ошибка сервера (HTTP ${res.status})`;
    throw new Error(serverMsg);
  }

  if (typeof data.url !== 'string' || data.url.startsWith('blob:') || data.url.startsWith('data:')) {
    throw new Error('Сервер вернул некорректную ссылку на изображение.');
  }

  return {
    url: data.url,
    fileName: data.fileName || file.name,
    size: data.size || `${(file.size / (1024 * 1024)).toFixed(1)} МБ`,
  };
}

export async function uploadBlobToServer(blob: Blob, fileName: string): Promise<string> {
  const res = await uploadBlobWithBase64(blob, fileName);
  return res.url || res.base64;
}

async function compressImageIfNeeded(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') || file.type.includes('svg')) {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX_DIM = 1920;
      let { width, height } = img;
      if (width > MAX_DIM || height > MAX_DIM) {
        if (width > height) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        } else {
          width = Math.round((width * MAX_DIM) / height);
          height = MAX_DIM;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    };
    img.src = url;
  });
}

export async function uploadFileToServer(file: File): Promise<{ url: string; size: string; name: string }> {
  try {
    const base64 = await compressImageIfNeeded(file);
    if (!base64) {
      throw new Error('Failed to read file');
    }

    const url = await uploadBase64ToServer(base64, file.name);
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1) + ' МБ';
    return {
      url,
      size: sizeMb,
      name: file.name,
    };
  } catch (err: any) {
    throw err;
  }
}
