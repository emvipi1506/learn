import type {
  AIFeedbackResult,
  GameDialogueLine,
  MediaVocabEntry,
  MusicLine,
  ShadowingFeedbackResult,
} from '../types';

const GEMINI_KEY_STORAGE = 'grimoire_gemini_api_key';
const GEMINI_MODEL_CANDIDATES = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
] as const;

type GeminiEndpointMode = 'ai-studio' | 'vertex-express';

let cachedApiKey: string | null = null;
let cachedWorkingModel: string | null = null;
let cachedEndpointMode: GeminiEndpointMode = 'ai-studio';

const GEMINI_TIMEOUT_MS = 25000;
const GEMINI_AUDIO_TIMEOUT_MS = 45000;
const MEDIA_BATCH_SIZE = 20;
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const MAX_MEDIA_VOCAB_ITEMS = 12;

function ensureCacheForKey(trimmedKey: string): void {
  if (cachedApiKey !== trimmedKey) {
    cachedApiKey = trimmedKey;
    cachedWorkingModel = null;
    cachedEndpointMode = 'ai-studio';
  }
}

export function resetGeminiModelCache(): void {
  cachedApiKey = null;
  cachedWorkingModel = null;
  cachedEndpointMode = 'ai-studio';
}

function buildGeminiEndpoint(model: string, mode: GeminiEndpointMode = 'ai-studio'): string {
  if (mode === 'vertex-express') {
    return `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`;
  }
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

/**
 * Tự động truy vấn danh sách model khả dụng cho API Key hiện tại (khi các tên model mặc định trả về 404).
 */
export async function discoverAvailableGeminiModels(apiKey: string): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) return [];
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=50', {
      headers: { 'x-goog-api-key': trimmedKey },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const list = Array.isArray(data.models) ? data.models : [];
    const usable = list
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => m.name!.replace(/^models\//, ''))
      .filter(
        (name) =>
          !/gemma-|embedding|imagen|-image|veo|tts|live|audio|robotics|computer-use|learnlm|deep-research|-exp/i.test(
            name
          )
      );

    // Ưu tiên flash-lite -> flash -> pro -> các model gemini khác
    return usable.sort((a, b) => {
      const score = (n: string) => {
        if (/gemini-4.*flash-lite/i.test(n)) return 110;
        if (/gemini-3\.\d+.*flash-lite/i.test(n)) return 105;
        if (/flash-lite/i.test(n)) return 95;
        if (/gemini-4.*flash/i.test(n)) return 90;
        if (/gemini-3\.\d+.*flash/i.test(n)) return 85;
        if (/flash/i.test(n)) return 80;
        if (/gemini-4/i.test(n)) return 70;
        if (/gemini-3/i.test(n)) return 60;
        if (/pro/i.test(n)) return 50;
        return 10;
      };
      return score(b) - score(a);
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Kiểm tra nhanh kết nối Gemini API Key, liệt kê model khả dụng từ Google AI Studio và trả về model đang hoạt động.
 */
export async function testGeminiConnection(apiKey: string): Promise<{
  ok: boolean;
  model?: string;
  availableModels?: string[];
  message: string;
}> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return { ok: false, message: 'Vui lòng dán Gemini API Key trước khi kiểm tra.' };
  }
  ensureCacheForKey(trimmedKey);
  const availableModels = await discoverAvailableGeminiModels(trimmedKey);
  try {
    const reply = await callGeminiGenerateContent({
      apiKey: trimmedKey,
      parts: [{ text: 'Reply with OK only.' }],
      temperature: 0,
      timeoutMs: 15000,
      preDiscoveredModels: availableModels,
    });
    const endpointSuffix = cachedEndpointMode === 'vertex-express' ? ' · Vertex Express' : '';
    const modelNote = cachedWorkingModel ? `model: ${cachedWorkingModel}${endpointSuffix}` : 'đã kết nối';
    return {
      ok: true,
      model: cachedWorkingModel || undefined,
      availableModels,
      message: `Kết nối thành công (${modelNote})! Phản hồi: ${reply.slice(0, 30)}`,
    };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : 'Không thể kết nối Gemini API.';
    const sampleModels =
      availableModels.length > 0
        ? ` (Key của bạn đang mở: ${availableModels.slice(0, 4).join(', ')})`
        : trimmedKey.startsWith('AQ.')
        ? ' (Khóa AQ. dùng Vertex AI Express Mode — hãy kiểm tra quyền truy cập model hoặc hạn mức)'
        : ' (Không lấy được danh sách model — hãy kiểm tra lại API Key hoặc mạng)';
    return {
      ok: false,
      availableModels,
      message: `${baseMsg}${sampleModels}`,
    };
  }
}

export function cleanAudioMimeType(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  if (base === 'video/mp4') return 'audio/mp4';
  if (base.startsWith('audio/')) return base;
  if (!base && typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    const isWebKit =
      /iP(hone|ad|od)/i.test(ua) ||
      (/AppleWebKit/i.test(ua) && !/Chrome|Chromium|Edg\//i.test(ua));
    if (isWebKit) return 'audio/mp4';
  }
  return 'audio/webm';
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (blob.size > MAX_AUDIO_BYTES) {
    throw new Error('Bản ghi âm vượt quá 15MB. Hãy thu ngắn hơn hoặc chép văn bản để chấm.');
  }
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function getSavedGeminiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): boolean {
  try {
    const trimmed = key.trim();
    ensureCacheForKey(trimmed);
    if (!trimmed) {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
      return true;
    }
    localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    return localStorage.getItem(GEMINI_KEY_STORAGE) === trimmed;
  } catch {
    return false;
  }
}

export function extractJsonObject(raw: string): string {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first !== -1 && last !== -1 && last > first) {
    return cleaned.slice(first, last + 1);
  }
  return cleaned;
}

function normalizeBandScore(value: unknown, fallback = 5.0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(0, Math.min(9, num));
  return Math.round(clamped * 2) / 2;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((s) => s.length > 0);
}

/**
 * Phân tích an toàn và chuẩn hóa phản hồi JSON từ Gemini AI trước khi hiển thị lên UI
 */
export function parseAndNormalizeGeminiFeedback(rawText: string): AIFeedbackResult {
  const candidate = extractJsonObject(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new Error('Phản hồi từ AI không phải JSON hợp lệ. Vui lòng thử chấm lại.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Dữ liệu đánh giá từ AI chưa đúng định dạng.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawCriteria = Array.isArray(obj.criteria) ? obj.criteria : [];
  const criteria = rawCriteria
    .map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const c = item as Record<string, unknown>;
      const name = typeof c.name === 'string' && c.name.trim() ? c.name.trim() : '';
      const commentVi = typeof c.commentVi === 'string' ? c.commentVi.trim() : '';
      if (!name) return null;
      return {
        name,
        score: normalizeBandScore(c.score, 5.0),
        commentVi: commentVi || 'Chưa có nhận xét chi tiết.',
      };
    })
    .filter((c): c is { name: string; score: number; commentVi: string } => c !== null);

  if (criteria.length === 0) {
    throw new Error('Dữ liệu đánh giá từ AI thiếu điểm các tiêu chí IELTS.');
  }

  const avgCriteria =
    criteria.reduce((sum, item) => sum + item.score, 0) / criteria.length;
  const overallBand =
    typeof obj.overallBand === 'number' && Number.isFinite(obj.overallBand)
      ? normalizeBandScore(obj.overallBand)
      : normalizeBandScore(avgCriteria);

  const strengthsVi = normalizeStringArray(obj.strengthsVi);
  const improvementsVi = normalizeStringArray(obj.improvementsVi);

  const transcriptEn =
    typeof obj.transcriptEn === 'string' && obj.transcriptEn.trim()
      ? obj.transcriptEn.trim()
      : undefined;

  return {
    overallBand,
    criteria,
    strengthsVi: strengthsVi.length > 0 ? strengthsVi : ['Bài làm đã bám sát chủ đề được giao.'],
    improvementsVi:
      improvementsVi.length > 0
        ? improvementsVi
        : ['Mở rộng thêm từ vựng học thuật và cấu trúc câu phức để nâng Band.'],
    upgradedVersionEn:
      typeof obj.upgradedVersionEn === 'string' ? obj.upgradedVersionEn.trim() : '',
    encouragementVi:
      typeof obj.encouragementVi === 'string' && obj.encouragementVi.trim()
        ? obj.encouragementVi.trim()
        : 'Giữ vững nhịp luyện tập mỗi ngày, ngọn lửa Band 6.5 đang tiến rất gần.',
    ...(transcriptEn ? { transcriptEn } : {}),
  };
}

async function callGeminiSingleAttempt(params: {
  apiKey: string;
  model: string;
  parts: Array<Record<string, unknown>>;
  temperature?: number;
  responseMimeType?: string;
  timeoutMs: number;
  endpointMode: GeminiEndpointMode;
}): Promise<Response | 'TIMEOUT'> {
  const {
    apiKey,
    model,
    parts,
    temperature,
    responseMimeType,
    timeoutMs,
    endpointMode,
  } = params;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const generationConfig: Record<string, unknown> = {};
    if (typeof temperature === 'number') {
      generationConfig.temperature = temperature;
    }
    if (responseMimeType) {
      generationConfig.responseMimeType = responseMimeType;
    }

    return await fetch(buildGeminiEndpoint(model, endpointMode), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'TIMEOUT';
    }
    throw new Error('Không thể kết nối tới máy chủ Gemini AI. Vui lòng kiểm tra kết nối mạng.');
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callGeminiGenerateContent(params: {
  apiKey: string;
  parts: Array<Record<string, unknown>>;
  temperature: number;
  responseMimeType?: string;
  timeoutMs: number;
  preDiscoveredModels?: string[];
}): Promise<string> {
  const { apiKey, parts, temperature, responseMimeType, timeoutMs, preDiscoveredModels } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Bạn chưa nhập Gemini API Key trong mục Cài đặt.');
  }

  ensureCacheForKey(trimmedKey);

  const orderedModels = cachedWorkingModel
    ? [cachedWorkingModel, ...GEMINI_MODEL_CANDIDATES.filter((m) => m !== cachedWorkingModel)]
    : [...GEMINI_MODEL_CANDIDATES];

  const isFatal400Error = (errBody: string) =>
    /api_key_invalid|api key not valid|api_key_not_found|api key expired|user location is not supported|location is not supported|not available in your country|country.*not supported/i.test(
      errBody
    );

  const tryModels = async (
    models: string[],
    endpointMode: GeminiEndpointMode
  ): Promise<{ response: Response | null; status: number; errorText: string; handled: boolean; timedOut: boolean }> => {
    let localStatus = 0;
    let localErr = '';
    let hadTimeout = false;

    for (const model of models) {
      const attemptRes = await callGeminiSingleAttempt({
        apiKey: trimmedKey,
        model,
        parts,
        temperature,
        responseMimeType,
        timeoutMs,
        endpointMode,
      });

      if (!attemptRes) {
        break;
      }

      if (attemptRes === 'TIMEOUT') {
        hadTimeout = true;
        if (cachedWorkingModel === model) {
          cachedWorkingModel = null;
        }
        continue;
      }

      // Khi gặp 400 (không phải lỗi sai API Key hay bị chặn vùng), tự động thử lại bỏ responseMimeType rồi chuyển sang model kế tiếp
      if (attemptRes.status === 400) {
        const errBody = await attemptRes.text();
        if (isFatal400Error(errBody)) {
          return { response: attemptRes, status: attemptRes.status, errorText: errBody, handled: true, timedOut: false };
        }

        if (responseMimeType) {
          const retryRes = await callGeminiSingleAttempt({
            apiKey: trimmedKey,
            model,
            parts,
            temperature,
            responseMimeType: undefined,
            timeoutMs,
            endpointMode,
          });
          if (!retryRes) break;
          if (retryRes === 'TIMEOUT') {
            hadTimeout = true;
            if (cachedWorkingModel === model) {
              cachedWorkingModel = null;
            }
            continue;
          }
          if (retryRes.ok) {
            cachedWorkingModel = model;
            cachedEndpointMode = endpointMode;
            return { response: retryRes, status: retryRes.status, errorText: '', handled: true, timedOut: false };
          }
          if (retryRes.status === 400) {
            const retryErrBody = await retryRes.text();
            if (isFatal400Error(retryErrBody)) {
              return { response: retryRes, status: retryRes.status, errorText: retryErrBody, handled: true, timedOut: false };
            }
            if (!localStatus || localStatus === 404) {
              localStatus = 400;
              localErr = retryErrBody || errBody;
            }
            if (cachedWorkingModel === model) {
              cachedWorkingModel = null;
            }
            continue;
          }
          if (retryRes.status === 404 || retryRes.status === 503 || retryRes.status === 500) {
            const retryErrBody = await retryRes.text();
            if (!localStatus || localStatus === 404) {
              localStatus = 400;
              localErr = errBody || retryErrBody;
            }
            if (cachedWorkingModel === model) {
              cachedWorkingModel = null;
            }
            continue;
          }
          return {
            response: retryRes,
            status: retryRes.status,
            errorText: await retryRes.text(),
            handled: true,
            timedOut: false,
          };
        }

        if (!localStatus || localStatus === 404) {
          localStatus = 400;
          localErr = errBody;
        }
        if (cachedWorkingModel === model) {
          cachedWorkingModel = null;
        }
        continue;
      }

      if (attemptRes.status === 404) {
        const err404 = await attemptRes.text();
        if (!localStatus) {
          localStatus = 404;
          localErr = err404;
        }
        if (cachedWorkingModel === model) {
          cachedWorkingModel = null;
        }
        continue;
      }

      if (attemptRes.status === 503 || attemptRes.status === 500) {
        const errServer = await attemptRes.text();
        if (!localStatus || localStatus === 404) {
          localStatus = attemptRes.status;
          localErr = errServer;
        }
        if (cachedWorkingModel === model) {
          cachedWorkingModel = null;
        }
        continue;
      }

      if (attemptRes.ok) {
        cachedWorkingModel = model;
        cachedEndpointMode = endpointMode;
        return { response: attemptRes, status: attemptRes.status, errorText: '', handled: true, timedOut: false };
      }

      return {
        response: attemptRes,
        status: attemptRes.status,
        errorText: await attemptRes.text(),
        handled: true,
        timedOut: false,
      };
    }

    return { response: null, status: localStatus, errorText: localErr, handled: false, timedOut: hadTimeout };
  };

  let activeEndpointMode: GeminiEndpointMode = cachedEndpointMode;
  let attempt = await tryModels(orderedModels, activeEndpointMode);

  // Hỗ trợ khóa AQ. (Vertex AI Express Mode): nếu AI Studio trả 401/403 (hoặc API key not valid), thử fallback sang aiplatform.googleapis.com
  if (
    trimmedKey.startsWith('AQ.') &&
    activeEndpointMode === 'ai-studio' &&
    (!attempt.response || !attempt.response.ok) &&
    (attempt.status === 401 ||
      attempt.status === 403 ||
      /api_key_invalid|api key not valid/i.test(attempt.errorText))
  ) {
    activeEndpointMode = 'vertex-express';
    const vertexAttempt = await tryModels(orderedModels, 'vertex-express');
    if (vertexAttempt.response?.ok || vertexAttempt.timedOut || (vertexAttempt.status && vertexAttempt.status !== 404)) {
      attempt = vertexAttempt;
    }
  }

  if (
    !attempt.handled &&
    activeEndpointMode === 'ai-studio' &&
    (attempt.timedOut || attempt.status === 400 || attempt.status === 404 || attempt.status === 503 || attempt.status === 500)
  ) {
    const discovered =
      preDiscoveredModels !== undefined
        ? preDiscoveredModels
        : await discoverAvailableGeminiModels(trimmedKey);
    const extraModels = discovered.filter((m) => !orderedModels.includes(m));
    if (extraModels.length > 0) {
      const retryAttempt = await tryModels(extraModels.slice(0, 4), activeEndpointMode);
      const round1HadRealServerError =
        attempt.timedOut || attempt.status === 400 || attempt.status === 503 || attempt.status === 500;
      const round2Only404 = !retryAttempt.handled && !retryAttempt.timedOut && retryAttempt.status === 404;
      if (retryAttempt.handled || !(round1HadRealServerError && round2Only404)) {
        attempt = retryAttempt;
      }
    }
  }

  const response = attempt.response;
  const lastStatus = attempt.status;
  const lastErrorText = attempt.errorText;

  if (!response && attempt.timedOut) {
    throw new Error(
      `Quá thời gian phản hồi AI (${Math.round(timeoutMs / 1000)} giây) trên tất cả model khả dụng. Hãy kiểm tra mạng và thử lại.`
    );
  }

  if (!response || !response.ok) {
    const status = response ? lastStatus || response.status : lastStatus;
    const errText = lastErrorText;
    if (
      status === 401 ||
      status === 403 ||
      /api_key_invalid|api key not valid/i.test(errText)
    ) {
      throw new Error('Gemini API Key không hợp lệ hoặc chưa được cấp quyền. Hãy kiểm tra lại trong mục Cài đặt.');
    }
    if (status === 400) {
      let shortDetail = '';
      try {
        const parsedErr = JSON.parse(errText) as { error?: { message?: string; status?: string } };
        shortDetail = parsedErr?.error?.message?.trim() || parsedErr?.error?.status?.trim() || '';
      } catch {
        shortDetail = errText.replace(/\s+/g, ' ').trim();
      }
      const hasAudioPart = parts.some((p) => Boolean(p && typeof p === 'object' && 'inlineData' in p));
      const base400Msg = hasAudioPart
        ? 'Yêu cầu hoặc định dạng âm thanh gửi lên Gemini AI chưa hợp lệ (400)'
        : 'Yêu cầu gửi lên Gemini AI chưa hợp lệ (400)';
      const fallbackHint = hasAudioPart
        ? '. Hãy thử thu lại hoặc gõ transcript.'
        : '. Vui lòng thử lại hoặc kiểm tra API Key trong Cài đặt.';
      const suffix = shortDetail ? ` — ${shortDetail.slice(0, 280)}` : fallbackHint;
      throw new Error(`${base400Msg}${suffix}`);
    }
    if (status === 404) {
      throw new Error(
        'Model Gemini AI hiện không khả dụng cho API Key này (404). Hãy tạo lại API Key mới tại Google AI Studio.'
      );
    }
    if (status === 429) {
      throw new Error('Đã vượt quá hạn mức gọi Gemini API (429). Vui lòng đợi một lát rồi thử lại.');
    }
    if (status === 500 || status === 503) {
      throw new Error(`Máy chủ Gemini AI đang quá tải hoặc gặp sự cố (${status}). Vui lòng thử lại sau ít phút.`);
    }
    throw new Error(`Lỗi kết nối Gemini API (${status}): ${errText.slice(0, 160)}`);
  }

  let data: {
    promptFeedback?: { blockReason?: string };
    candidates?: Array<{
      finishReason?: string;
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  try {
    data = await response.json();
  } catch {
    throw new Error('Máy chủ Gemini AI trả về dữ liệu JSON không hợp lệ. Vui lòng thử lại.');
  }

  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new Error(
      `Nội dung gửi lên bị bộ lọc an toàn của AI chặn (${blockReason}). Hãy điều chỉnh lại nội dung.`
    );
  }

  const candidate = data?.candidates?.[0];
  const finishReason = candidate?.finishReason;
  if (finishReason === 'SAFETY') {
    throw new Error('Phản hồi từ AI bị chặn bởi bộ lọc an toàn (SAFETY). Hãy chỉnh sửa nội dung và thử lại.');
  }
  if (finishReason === 'RECITATION') {
    throw new Error('Phản hồi từ AI bị chặn do trùng lặp tài liệu (RECITATION). Hãy diễn đạt lại theo ý của bạn.');
  }
  if (finishReason === 'MAX_TOKENS') {
    throw new Error('Phản hồi từ AI bị cắt ngắn do vượt giới hạn độ dài (MAX_TOKENS). Vui lòng thử lại.');
  }

  return (
    candidate?.content?.parts?.map((p) => p.text || '').join('\n') || ''
  );
}

/**
 * Chép lời nguyên văn tiếng Anh từ bản ghi âm Speaking bằng Gemini 2.5 Flash
 */
export async function transcribeAudioWithGemini(params: {
  apiKey: string;
  audioBlob: Blob;
  promptHint?: string;
}): Promise<string> {
  const { apiKey, audioBlob, promptHint } = params;
  if (!audioBlob || audioBlob.size === 0) {
    throw new Error('Bản ghi âm trống. Hãy thu âm lại rồi thử chép lời.');
  }

  const base64Audio = await blobToBase64(audioBlob);
  const mimeType = cleanAudioMimeType(audioBlob.type);
  const instruction = `Listen to this IELTS Speaking audio recording and transcribe accurately what the speaker says in English.
${promptHint ? `Topic context: ${promptHint}\n` : ''}Rules:
- Return ONLY the plain English transcript text with natural punctuation.
- Do NOT add markdown, labels, translations, or explanations.
- If no intelligible speech is heard, return an empty string.`;

  const rawText = await callGeminiGenerateContent({
    apiKey,
    parts: [
      { text: instruction },
      { inlineData: { mimeType, data: base64Audio } },
    ],
    temperature: 0.1,
    timeoutMs: GEMINI_AUDIO_TIMEOUT_MS,
  });

  const cleaned = rawText.replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim();
  if (!cleaned) {
    throw new Error('Không nghe rõ lời nói tiếng Anh trong bản ghi âm. Hãy kiểm tra micro và thử thu lại.');
  }
  return cleaned;
}

export async function evaluateWithGemini(params: {
  apiKey: string;
  skill: 'writing' | 'speaking';
  promptTitle: string;
  promptText: string;
  userResponse: string;
  targetBand?: number;
  audioBlob?: Blob | null;
}): Promise<AIFeedbackResult> {
  const { apiKey, skill, promptTitle, promptText, userResponse, targetBand = 6.5, audioBlob } = params;
  const hasAudio = skill === 'speaking' && Boolean(audioBlob && audioBlob.size > 0);

  const criteriaSpec =
    skill === 'writing'
      ? '4 tiêu chí IELTS Writing: Task Achievement / Response (TA/TR), Coherence & Cohesion (CC), Lexical Resource (LR), Grammatical Range & Accuracy (GRA)'
      : hasAudio
      ? '4 tiêu chí IELTS Speaking: Fluency & Coherence (FC), Lexical Resource (LR), Grammatical Range & Accuracy (GRA), Pronunciation / Clarity (PR) đánh giá trực tiếp từ bản ghi âm'
      : '4 tiêu chí IELTS Speaking: Fluency & Coherence (FC), Lexical Resource (LR), Grammatical Range & Accuracy (GRA), Pronunciation / Clarity ước lượng từ transcript (PR)';

  const transcriptSchemaLine = hasAudio
    ? '\n  "transcriptEn": "Chép lại nguyên văn câu trả lời tiếng Anh nghe được từ bản ghi âm",'
    : '';

  const systemInstruction = `Bạn là Giám khảo IELTS thân thiện, chuyên kèm học viên Việt Nam đi từ mất gốc lên Band ${targetBand}.
Hãy chấm bài ${skill.toUpperCase()} dưới đây công tâm theo ${criteriaSpec}.
TRẢ VỀ DUY NHẤT 1 JSON HỢP LỆ (không kèm markdown hay chữ thừa) theo đúng cấu trúc:
{
  "overallBand": 5.5,${transcriptSchemaLine}
  "criteria": [
    { "name": "Tên tiêu chí", "score": 5.5, "commentVi": "Nhận xét ngắn gọn, dễ hiểu bằng tiếng Việt kèm ví dụ lỗi từ bài làm" }
  ],
  "strengthsVi": ["Điểm tốt 1", "Điểm tốt 2"],
  "improvementsVi": ["Cách sửa cụ thể 1 (kèm câu gốc -> câu sửa)", "Cách sửa cụ thể 2"],
  "upgradedVersionEn": "Phiên bản viết lại tự nhiên đạt khoảng Band 6.5 - 7.0 bằng tiếng Anh",
  "encouragementVi": "1 câu động viên ngắn gọn theo phong cách Pháp sư cố vấn Dark Fantasy nhẹ nhàng"
}
Điểm số phải làm tròn theo thang IELTS (bội số của 0.5, từ 2.0 đến 9.0).`;

  const trimmedResponse = userResponse.trim();
  const userMessage = hasAudio
    ? `Chủ đề: ${promptTitle}
Đề bài: ${promptText}
Hãy nghe trực tiếp file ghi âm đính kèm, chép chính xác lời nói vào "transcriptEn" và chấm điểm theo giọng nói thực tế.${trimmedResponse ? `\n\nGhi chú/Transcript học viên gõ thêm (chỉ dùng tham khảo):\n"""\n${trimmedResponse}\n"""` : ''}`
    : `Chủ đề: ${promptTitle}
Đề bài: ${promptText}

Bài làm của học viên:
"""
${userResponse}
"""`;

  const parts: Array<Record<string, unknown>> = [{ text: `${systemInstruction}\n\n${userMessage}` }];
  if (hasAudio && audioBlob) {
    const base64Audio = await blobToBase64(audioBlob);
    parts.push({
      inlineData: {
        mimeType: cleanAudioMimeType(audioBlob.type),
        data: base64Audio,
      },
    });
  }

  const rawText = await callGeminiGenerateContent({
    apiKey,
    parts,
    temperature: 0.35,
    responseMimeType: 'application/json',
    timeoutMs: hasAudio ? GEMINI_AUDIO_TIMEOUT_MS : GEMINI_TIMEOUT_MS,
  });

  if (!rawText) {
    throw new Error('AI không trả về nội dung đánh giá. Vui lòng thử lại.');
  }

  return parseAndNormalizeGeminiFeedback(rawText);
}

function normalizeMediaVocabList(rawVocab: unknown, prefix: string): MediaVocabEntry[] {
  if (!Array.isArray(rawVocab)) return [];
  const result: MediaVocabEntry[] = [];
  for (let i = 0; i < rawVocab.length; i++) {
    const item = rawVocab[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const v = item as Record<string, unknown>;
    const word = typeof v.word === 'string' ? v.word.trim() : '';
    const meaningVi = typeof v.meaningVi === 'string' ? v.meaningVi.trim() : '';
    if (!word || !meaningVi) continue;
    result.push({
      id: `${prefix}_v_${i + 1}`,
      word,
      ipa: typeof v.ipa === 'string' ? v.ipa.trim() : '',
      pos: typeof v.pos === 'string' && v.pos.trim() ? v.pos.trim() : 'cụm từ',
      meaningVi,
      exampleEn: typeof v.exampleEn === 'string' && v.exampleEn.trim() ? v.exampleEn.trim() : word,
      exampleVi: typeof v.exampleVi === 'string' && v.exampleVi.trim() ? v.exampleVi.trim() : meaningVi,
      ...(typeof v.noteVi === 'string' && v.noteVi.trim() ? { noteVi: v.noteVi.trim() } : {}),
    });
  }
  return result;
}

function mergeMediaVocab(
  existing: MediaVocabEntry[],
  incoming: MediaVocabEntry[],
  prefix: string,
  maxItems = MAX_MEDIA_VOCAB_ITEMS
): MediaVocabEntry[] {
  const seen = new Set<string>();
  const merged: MediaVocabEntry[] = [];
  for (const item of [...existing, ...incoming]) {
    const key = item.word.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push({
      ...item,
      id: `${prefix}_v_${merged.length + 1}`,
    });
    if (merged.length >= maxItems) break;
  }
  return merged;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function parseJsonSafe<T>(rawText: string, contextLabel: string): T {
  try {
    const parsed = JSON.parse(extractJsonObject(rawText));
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Not an object');
    }
    return parsed as T;
  } catch {
    throw new Error(`Phản hồi AI cho ${contextLabel} chưa đúng định dạng JSON. Vui lòng thử bấm phân tích lại.`);
  }
}

function parseRawIndex(rawIndex: unknown): number | null {
  if (typeof rawIndex === 'number' && Number.isInteger(rawIndex) && rawIndex >= 0) {
    return rawIndex;
  }
  if (typeof rawIndex === 'string' && /^\d+$/.test(rawIndex.trim())) {
    return Number(rawIndex.trim());
  }
  return null;
}

type BatchIndexMode = 'global' | 'zero-based' | 'one-based';

/**
 * Ánh xạ chỉ số câu trả về từ AI vào đúng tập chỉ số toàn cục `batchIndices` của lô hiện tại.
 * - Nếu AI đánh lại chỉ số cục bộ `0..batch.length-1` hoặc `1..batch.length` ở lô `b >= 1`, tự động ánh xạ sang `batchIndices`.
 * - Không bao giờ cho phép ghi đè ngược lên các lô trước hoặc ngoài phạm vi lô hiện tại.
 */
export function resolveBatchLineIndex(
  rawIndex: unknown,
  positionInBatch: number,
  batchIndices: number[],
  mode: boolean | BatchIndexMode = 'global'
): number {
  const fallback = batchIndices[positionInBatch] ?? batchIndices[0] ?? 0;
  const parsed = parseRawIndex(rawIndex);
  if (parsed === null) return fallback;

  const resolvedMode: BatchIndexMode =
    mode === true ? 'zero-based' : mode === false ? 'global' : mode;

  if (resolvedMode === 'zero-based') {
    return parsed >= 0 && parsed < batchIndices.length ? batchIndices[parsed] : fallback;
  }

  if (resolvedMode === 'one-based') {
    return parsed >= 1 && parsed <= batchIndices.length ? batchIndices[parsed - 1] : fallback;
  }

  if (batchIndices.includes(parsed)) {
    return parsed;
  }

  if (parsed >= 0 && parsed < batchIndices.length) {
    return batchIndices[parsed];
  }

  return fallback;
}

function detectRelativeBatchMode(
  rawLines: Array<{ index?: unknown }>,
  batchIndices: number[]
): BatchIndexMode {
  if (batchIndices.length === 0) return 'global';
  const parsedIndices = rawLines
    .filter((item): item is { index?: unknown } => Boolean(item && typeof item === 'object'))
    .map((item) => parseRawIndex(item.index))
    .filter((n): n is number => n !== null);

  if (parsedIndices.length === 0) return 'global';

  const first = parsedIndices[0];
  if (!batchIndices.includes(0) && first === 0) {
    return 'zero-based';
  }

  const allWithinOneBased = parsedIndices.every((n) => n >= 1 && n <= batchIndices.length);
  if (first === 1 && allWithinOneBased) {
    if (!batchIndices.includes(1)) {
      return 'one-based';
    }
    if (
      parsedIndices.length === batchIndices.length &&
      parsedIndices.every((n, i) => n === i + 1) &&
      !parsedIndices.includes(0) &&
      batchIndices[0] === 0
    ) {
      return 'one-based';
    }
  }

  return 'global';
}

function isSplittableBatchError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /MAX_TOKENS|RECITATION|không phải JSON|định dạng JSON|Unexpected end/i.test(msg);
}

/**
 * Phân tích FULL lời bài hát bằng Gemini AI (dịch tiếng Việt, giải thích slang/idiom, rút trích từ vựng).
 * Chia lô 20 câu, tự chia nhỏ nếu gặp MAX_TOKENS/JSON cụt, hỗ trợ resume phần chưa dịch và gọi `onProgress` sau mỗi lô.
 */
export async function analyzeMusicLyricsWithGemini(params: {
  apiKey: string;
  title: string;
  artist: string;
  lines: MusicLine[];
  forceRetranslate?: boolean;
  existingVocab?: MediaVocabEntry[];
  onProgress?: (progress: {
    completedBatches: number;
    totalBatches: number;
    lines: MusicLine[];
    vocab: MediaVocabEntry[];
  }) => void;
}): Promise<{ lines: MusicLine[]; vocab: MediaVocabEntry[] }> {
  const { apiKey, title, artist, lines, forceRetranslate = false, existingVocab = [], onProgress } = params;
  const targetLines = lines.slice(0, 300);

  const mapByIdx = new Map<number, { vi?: string; slangNoteVi?: string }>();
  if (!forceRetranslate) {
    targetLines.forEach((line, idx) => {
      if (line.vi?.trim()) {
        mapByIdx.set(idx, {
          vi: line.vi.trim(),
          ...(line.slangNoteVi?.trim() ? { slangNoteVi: line.slangNoteVi.trim() } : {}),
        });
      }
    });
  }

  const allIndexed = targetLines.map((line, idx) => ({ line, idx }));
  const pendingItems = forceRetranslate
    ? allIndexed
    : allIndexed.filter(({ line }) => !line.vi?.trim());
  const workItems = pendingItems.length > 0 ? pendingItems : allIndexed;

  let collectedVocab: MediaVocabEntry[] = forceRetranslate ? [] : mergeMediaVocab([], existingVocab, 'music');

  const buildCurrentLines = () =>
    lines.map((line, idx) => {
      const info = mapByIdx.get(idx);
      if (!info) return line;
      return {
        ...line,
        ...(info.vi ? { vi: info.vi } : {}),
        ...(info.slangNoteVi ? { slangNoteVi: info.slangNoteVi } : {}),
      };
    });

  const queue: Array<Array<{ line: MusicLine; idx: number }>> = chunkArray(workItems, MEDIA_BATCH_SIZE);
  let totalBatches = queue.length;
  let completedBatches = 0;

  while (queue.length > 0) {
    const batch = queue.shift()!;
    const batchIndices = batch.map((b) => b.idx);
    const numbered = batch.map((b) => `${b.idx}: ${b.line.en}`).join('\n');
    const needMoreVocab = collectedVocab.length < MAX_MEDIA_VOCAB_ITEMS;
    const vocabQuotaHint = totalBatches === 1 ? '6–10' : '2–4';

    const prompt = `Bạn là giáo viên tiếng Anh am hiểu âm nhạc US-UK, tiếng lóng (slang) và thành ngữ (idiom), đang dạy học viên Việt Nam.
Bài hát: "${title}" — ${artist || 'Unknown'}

Hãy dịch ĐẦY ĐỦ TỪNG CÂU hát dưới đây sang tiếng Việt tự nhiên (bắt buộc giữ đúng "index" của từng câu và không được bỏ sót câu nào), giải thích ngắn gọn slang/idiom/ngữ pháp (nếu có)${
      needMoreVocab
        ? `, và rút trích ${vocabQuotaHint} từ vựng/idiom/slang đáng học nhất từ đoạn lời này.`
        : '.'
    }
TRẢ VỀ DUY NHẤT 1 JSON HỢP LỆ (không kèm markdown):
{
  "lines": [
    { "index": ${batchIndices[0]}, "vi": "Bản dịch tiếng Việt mượt mà", "slangNoteVi": "Giải thích ngắn slang/idiom/ngữ pháp nếu có, hoặc để trống" }
  ]${
    needMoreVocab
      ? `,
  "vocab": [
    {
      "word": "từ hoặc cụm từ",
      "ipa": "/phiên âm/",
      "pos": "idiom | slang | cụm động từ | danh từ | động từ | tính từ",
      "meaningVi": "Nghĩa tiếng Việt",
      "exampleEn": "Câu hát hoặc ví dụ ngắn bằng tiếng Anh",
      "exampleVi": "Nghĩa tiếng Việt của câu ví dụ",
      "noteVi": "Ghi chú sắc thái sử dụng (tùy chọn)"
    }
  ]`
      : ''
  }
}

Lời bài hát:
${numbered}`;

    let parsed: {
      lines?: Array<{ index?: unknown; vi?: unknown; slangNoteVi?: unknown }>;
      vocab?: unknown;
    };

    try {
      const rawText = await callGeminiGenerateContent({
        apiKey,
        parts: [{ text: prompt }],
        temperature: 0.25,
        responseMimeType: 'application/json',
        timeoutMs: GEMINI_AUDIO_TIMEOUT_MS,
      });
      parsed = parseJsonSafe(rawText, 'lời bài hát');
    } catch (err) {
      if (batch.length > 2 && isSplittableBatchError(err)) {
        const mid = Math.ceil(batch.length / 2);
        queue.unshift(batch.slice(0, mid), batch.slice(mid));
        totalBatches += 1;
        continue;
      }
      throw err;
    }

    if (Array.isArray(parsed.lines)) {
      const indexMode = detectRelativeBatchMode(parsed.lines, batchIndices);
      for (let i = 0; i < parsed.lines.length; i++) {
        const item = parsed.lines[i];
        if (!item || typeof item !== 'object') continue;
        const resolvedIdx = resolveBatchLineIndex(item.index, i, batchIndices, indexMode);
        const vi = typeof item.vi === 'string' ? item.vi.trim() : '';
        const slangNoteVi = typeof item.slangNoteVi === 'string' ? item.slangNoteVi.trim() : '';
        if (vi || slangNoteVi) {
          mapByIdx.set(resolvedIdx, {
            ...(vi ? { vi } : {}),
            ...(slangNoteVi ? { slangNoteVi } : {}),
          });
        }
      }
    }

    if (needMoreVocab && parsed.vocab) {
      const batchVocab = normalizeMediaVocabList(parsed.vocab, 'music');
      collectedVocab = mergeMediaVocab(collectedVocab, batchVocab, 'music');
    }

    completedBatches += 1;
    onProgress?.({
      completedBatches,
      totalBatches,
      lines: buildCurrentLines(),
      vocab: collectedVocab,
    });
  }

  const enrichedLines = buildCurrentLines();
  const translatedCount = enrichedLines.filter((l) => Boolean(l.vi?.trim())).length;

  if (translatedCount === 0) {
    throw new Error('AI chưa trả về bản dịch cho từng câu hát. Vui lòng thử bấm "Phân Tích Lại AI".');
  }

  return {
    lines: enrichedLines,
    vocab: collectedVocab,
  };
}

/**
 * Phân tích FULL hội thoại Cutscene Game AAA bằng Gemini AI (tự phân vai nhân vật, dịch sắc thái, giải thích slang, rút trích cụm giao tiếp).
 * Chia lô 20 câu, tự chia nhỏ nếu gặp MAX_TOKENS/JSON cụt, hỗ trợ resume và gọi `onProgress` sau mỗi lô.
 */
export async function analyzeGameDialogueWithGemini(params: {
  apiKey: string;
  gameTitle: string;
  sceneTitle: string;
  lines: GameDialogueLine[];
  forceRetranslate?: boolean;
  existingVocab?: MediaVocabEntry[];
  onProgress?: (progress: {
    completedBatches: number;
    totalBatches: number;
    lines: GameDialogueLine[];
    vocab: MediaVocabEntry[];
  }) => void;
}): Promise<{ lines: GameDialogueLine[]; vocab: MediaVocabEntry[] }> {
  const {
    apiKey,
    gameTitle,
    sceneTitle,
    lines,
    forceRetranslate = false,
    existingVocab = [],
    onProgress,
  } = params;
  const targetLines = lines.slice(0, 300);

  const mapByIdx = new Map<number, { speaker?: string; vi?: string; slangNoteVi?: string }>();
  if (!forceRetranslate) {
    targetLines.forEach((line, idx) => {
      if (line.vi?.trim()) {
        mapByIdx.set(idx, {
          ...(line.speaker?.trim() ? { speaker: line.speaker.trim() } : {}),
          vi: line.vi.trim(),
          ...(line.slangNoteVi?.trim() ? { slangNoteVi: line.slangNoteVi.trim() } : {}),
        });
      }
    });
  }

  const allIndexed = targetLines.map((line, idx) => ({ line, idx }));
  const pendingItems = forceRetranslate
    ? allIndexed
    : allIndexed.filter(({ line }) => !line.vi?.trim());
  const workItems = pendingItems.length > 0 ? pendingItems : allIndexed;

  let collectedVocab: MediaVocabEntry[] = forceRetranslate ? [] : mergeMediaVocab([], existingVocab, 'game');

  const buildCurrentLines = () =>
    lines.map((line, idx) => {
      const info = mapByIdx.get(idx);
      if (!info) return line;
      return {
        ...line,
        ...(info.speaker ? { speaker: info.speaker } : {}),
        ...(info.vi ? { vi: info.vi } : {}),
        ...(info.slangNoteVi ? { slangNoteVi: info.slangNoteVi } : {}),
      };
    });

  const queue: Array<Array<{ line: GameDialogueLine; idx: number }>> = chunkArray(workItems, MEDIA_BATCH_SIZE);
  let totalBatches = queue.length;
  let completedBatches = 0;

  while (queue.length > 0) {
    const batch = queue.shift()!;
    const batchIndices = batch.map((b) => b.idx);
    const numbered = batch.map((b) => `${b.idx}: [${b.line.speaker}] ${b.line.en}`).join('\n');
    const needMoreVocab = collectedVocab.length < MAX_MEDIA_VOCAB_ITEMS;
    const vocabQuotaHint = totalBatches === 1 ? '6–10' : '2–4';

    const prompt = `Bạn là chuyên gia tiếng Anh giao tiếp bản xứ và am hiểu cốt truyện Game AAA.
Game: "${gameTitle}" — Phân cảnh: "${sceneTitle}"

Hãy:
1) Tự động nhận diện và chuẩn hóa tên nhân vật nói cho từng dòng (nếu dòng đang ghi "Nhân vật", hãy suy luận tên nhân vật hợp lý theo bối cảnh game; giữ nguyên nếu đã rõ).
2) Dịch ĐẦY ĐỦ TỪNG CÂU thoại sang tiếng Việt đúng sắc thái nhân vật (bắt buộc giữ đúng "index" của từng câu).
3) Giải thích ngắn gọn tiếng lóng (slang), thành ngữ, hoặc sắc thái văn hóa trong câu (nếu có).${
      needMoreVocab
        ? `\n4) Rút trích ${vocabQuotaHint} cụm giao tiếp / slang / idiom hay nhất từ đoạn thoại này để học viên lưu vào sổ từ vựng.`
        : ''
    }

TRẢ VỀ DUY NHẤT 1 JSON HỢP LỆ:
{
  "lines": [
    { "index": ${batchIndices[0]}, "speaker": "Tên nhân vật", "vi": "Bản dịch tiếng Việt đúng tông", "slangNoteVi": "Giải thích slang/sắc thái nếu có" }
  ]${
    needMoreVocab
      ? `,
  "vocab": [
    {
      "word": "cụm giao tiếp / slang / từ vựng",
      "ipa": "/phiên âm/",
      "pos": "cụm giao tiếp | slang | idiom | cụm động từ | từ vựng",
      "meaningVi": "Nghĩa tiếng Việt",
      "exampleEn": "Câu thoại mẫu tiếng Anh",
      "exampleVi": "Nghĩa tiếng Việt",
      "noteVi": "Bối cảnh/sắc thái sử dụng"
    }
  ]`
      : ''
  }
}

Danh sách câu thoại:
${numbered}`;

    let parsed: {
      lines?: Array<{ index?: unknown; speaker?: unknown; vi?: unknown; slangNoteVi?: unknown }>;
      vocab?: unknown;
    };

    try {
      const rawText = await callGeminiGenerateContent({
        apiKey,
        parts: [{ text: prompt }],
        temperature: 0.25,
        responseMimeType: 'application/json',
        timeoutMs: GEMINI_AUDIO_TIMEOUT_MS,
      });
      parsed = parseJsonSafe(rawText, 'hội thoại game');
    } catch (err) {
      if (batch.length > 2 && isSplittableBatchError(err)) {
        const mid = Math.ceil(batch.length / 2);
        queue.unshift(batch.slice(0, mid), batch.slice(mid));
        totalBatches += 1;
        continue;
      }
      throw err;
    }

    if (Array.isArray(parsed.lines)) {
      const indexMode = detectRelativeBatchMode(parsed.lines, batchIndices);
      for (let i = 0; i < parsed.lines.length; i++) {
        const item = parsed.lines[i];
        if (!item || typeof item !== 'object') continue;
        const resolvedIdx = resolveBatchLineIndex(item.index, i, batchIndices, indexMode);
        const speaker = typeof item.speaker === 'string' && item.speaker.trim() ? item.speaker.trim() : '';
        const vi = typeof item.vi === 'string' ? item.vi.trim() : '';
        const slangNoteVi = typeof item.slangNoteVi === 'string' ? item.slangNoteVi.trim() : '';
        if (speaker || vi || slangNoteVi) {
          mapByIdx.set(resolvedIdx, {
            ...(speaker ? { speaker } : {}),
            ...(vi ? { vi } : {}),
            ...(slangNoteVi ? { slangNoteVi } : {}),
          });
        }
      }
    }

    if (needMoreVocab && parsed.vocab) {
      const batchVocab = normalizeMediaVocabList(parsed.vocab, 'game');
      collectedVocab = mergeMediaVocab(collectedVocab, batchVocab, 'game');
    }

    completedBatches += 1;
    onProgress?.({
      completedBatches,
      totalBatches,
      lines: buildCurrentLines(),
      vocab: collectedVocab,
    });
  }

  const enrichedLines = buildCurrentLines();
  const translatedCount = enrichedLines.filter((l) => Boolean(l.vi?.trim())).length;

  if (translatedCount === 0) {
    throw new Error('AI chưa trả về bản dịch cho từng câu thoại. Vui lòng thử bấm "Phân Tích Lại AI".');
  }

  return {
    lines: enrichedLines,
    vocab: collectedVocab,
  };
}

/**
 * Chấm phát âm & ngữ điệu Shadowing câu thoại game bằng Gemini AI.
 */
export async function evaluateShadowingWithGemini(params: {
  apiKey: string;
  speaker: string;
  targetLineEn: string;
  audioBlob?: Blob | null;
  userTranscript?: string;
}): Promise<ShadowingFeedbackResult> {
  const { apiKey, speaker, targetLineEn, audioBlob, userTranscript } = params;
  const hasAudio = Boolean(audioBlob && audioBlob.size > 0);
  if (!hasAudio && !userTranscript?.trim()) {
    throw new Error('Hãy thu âm giọng đọc của bạn trước khi nhờ AI chấm.');
  }

  const instruction = `Bạn là huấn luyện viên phát âm & ngữ điệu tiếng Anh (Shadowing Coach).
Nhân vật mẫu: ${speaker}
Câu thoại gốc: "${targetLineEn}"

${hasAudio ? 'Hãy nghe trực tiếp bản ghi âm đính kèm của học viên đang đọc nhại lại câu trên.' : `Học viên đọc ra văn bản: "${userTranscript}"`}
Đánh giá độ rõ âm, trọng âm, nối âm và ngữ điệu cảm xúc so với câu gốc.
TRẢ VỀ DUY NHẤT 1 JSON HỢP LỆ:
{
  "clarityScore": 82,
  "transcriptEn": "Lời bạn nghe được từ học viên",
  "pronunciationVi": "Nhận xét ngắn gọn về phát âm âm cuối, nguyên âm, trọng âm bằng tiếng Việt",
  "intonationVi": "Nhận xét về nhịp điệu, ngữ điệu và cảm xúc so với nhân vật gốc",
  "tipVi": "1 mẹo cụ thể để đọc câu này tự nhiên hơn"
}`;

  const parts: Array<Record<string, unknown>> = [{ text: instruction }];
  if (hasAudio && audioBlob) {
    const base64Audio = await blobToBase64(audioBlob);
    parts.push({
      inlineData: {
        mimeType: cleanAudioMimeType(audioBlob.type),
        data: base64Audio,
      },
    });
  }

  const rawText = await callGeminiGenerateContent({
    apiKey,
    parts,
    temperature: 0.3,
    responseMimeType: 'application/json',
    timeoutMs: hasAudio ? GEMINI_AUDIO_TIMEOUT_MS : GEMINI_TIMEOUT_MS,
  });

  const parsed = parseJsonSafe<Record<string, unknown>>(rawText, 'chấm phát âm Shadowing');
  const rawScore = Number(parsed.clarityScore);
  const clarityScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 75;

  return {
    clarityScore,
    transcriptEn:
      typeof parsed.transcriptEn === 'string' && parsed.transcriptEn.trim()
        ? parsed.transcriptEn.trim()
        : userTranscript?.trim() || targetLineEn,
    pronunciationVi:
      typeof parsed.pronunciationVi === 'string' && parsed.pronunciationVi.trim()
        ? parsed.pronunciationVi.trim()
        : 'Phát âm tương đối rõ các từ khóa chính.',
    intonationVi:
      typeof parsed.intonationVi === 'string' && parsed.intonationVi.trim()
        ? parsed.intonationVi.trim()
        : 'Nhịp điệu ổn, có thể nhấn mạnh thêm vào từ mang cảm xúc.',
    tipVi:
      typeof parsed.tipVi === 'string' && parsed.tipVi.trim()
        ? parsed.tipVi.trim()
        : 'Nghe lại câu mẫu và nhẩm theo nhịp ngắt nghỉ của nhân vật.',
  };
}
