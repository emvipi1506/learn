import type { GameDialogueLine, MusicLine } from '../types';

export interface LrclibSearchResult {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export interface ClozeQuestion {
  id: string;
  lineId: string;
  startSec: number;
  endSec: number;
  beforeBlank: string;
  afterBlank: string;
  answer: string;
  fullLine: string;
  vi?: string;
  speaker?: string;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Trích xuất YouTube Video ID (11 ký tự) từ URL đầy đủ, link rút gọn youtu.be, shorts, embed hoặc ID thô.
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const seg = url.pathname.split('/').filter(Boolean)[0];
      return seg && YOUTUBE_ID_REGEX.test(seg) ? seg : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = url.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (markerIdx !== -1 && parts[markerIdx + 1] && YOUTUBE_ID_REGEX.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    // Fallback regex khi URL thiếu chuẩn
  }

  const fallbackMatch = trimmed.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([a-zA-Z0-9_-]{11})/);
  return fallbackMatch ? fallbackMatch[1] : null;
}

/**
 * Chuyển chuỗi thời gian (00:12.34, 00:01:12,340, 1:05) thành số giây.
 */
export function parseTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length < 2 || parts.length > 3) return null;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;

  if (nums.length === 2) {
    const [mm, ss] = nums;
    return Math.round((mm * 60 + ss) * 100) / 100;
  }
  const [hh, mm, ss] = nums;
  return Math.round((hh * 3600 + mm * 60 + ss) * 100) / 100;
}

export function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hh = Math.floor(safe / 3600);
  const mm = Math.floor((safe % 3600) / 60);
  const ss = safe % 60;
  if (hh > 0) {
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function finalizeLineEndTimes<T extends { startSec: number; endSec?: number }>(lines: T[]): T[] {
  return lines.map((line, idx) => {
    if (typeof line.endSec === 'number' && line.endSec > line.startSec) {
      return line;
    }
    const next = lines[idx + 1];
    const inferredEnd =
      next && next.startSec > line.startSec ? next.startSec : Math.round((line.startSec + 5) * 100) / 100;
    return { ...line, endSec: inferredEnd };
  });
}

/**
 * Phân tích lời bài hát dạng LRC ([mm:ss.xx]) hoặc văn bản thuần (tự chia mốc thời gian tuần tự).
 */
export function parseLrcLyrics(raw: string): MusicLine[] {
  const rawLines = raw.split(/\r?\n/);
  const timestamped: MusicLine[] = [];
  const plainLines: string[] = [];

  const timeTagRegex = /\[(\d{1,3}:\d{2}(?:[.:]\d{1,3})?)\]/g;
  const metadataRegex = /^\[(ar|ti|al|au|by|length|offset|re|ve):.*\]$/i;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed || metadataRegex.test(trimmed)) continue;

    const matches = Array.from(trimmed.matchAll(timeTagRegex));
    if (matches.length > 0) {
      const text = trimmed.replace(timeTagRegex, '').trim();
      if (!text) continue;
      for (const m of matches) {
        const sec = parseTimestampToSeconds(m[1]);
        if (sec !== null) {
          timestamped.push({
            id: `ml_${timestamped.length + 1}`,
            startSec: sec,
            en: text,
          });
        }
      }
    } else {
      plainLines.push(trimmed);
    }
  }

  if (timestamped.length > 0) {
    timestamped.sort((a, b) => a.startSec - b.startSec);
    return finalizeLineEndTimes(
      timestamped.map((l, idx) => ({ ...l, id: `ml_${idx + 1}` }))
    );
  }

  // Fallback văn bản thuần: gán mốc thời gian 4 giây mỗi dòng để vẫn bấm nghe/lặp được
  const fallback = plainLines.map((text, idx) => ({
    id: `ml_${idx + 1}`,
    startSec: idx * 4,
    endSec: (idx + 1) * 4,
    en: text,
  }));
  return fallback;
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<v\s+([^>]+)>/gi, '$1: ')
    .replace(/<\/?[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeakerAndText(text: string): { speaker: string; en: string } {
  // Nhận diện dạng "Arthur Morgan: I'm afraid." (tên nhân vật <= 32 ký tự, không chứa URL)
  const match = text.match(/^([A-ZÀ-Ỹ][A-Za-zÀ-ỹ0-9 .'-]{1,30}):\s+(.+)$/);
  if (match && !/^https?$/i.test(match[1])) {
    return { speaker: match[1].trim(), en: match[2].trim() };
  }
  return { speaker: 'Nhân vật', en: text.trim() };
}

/**
 * Phân tích transcript YouTube (0:12 ...), file .SRT hoặc .VTT thành danh sách câu thoại có nhân vật & mốc thời gian.
 */
export function parseTranscriptToLines(raw: string): GameDialogueLine[] {
  const normalized = raw.replace(/^\uFEFF/, '').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\r?\n\s*\r?\n/);
  const srtVttRangeRegex =
    /^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  // 1. Thử phân tích định dạng SRT / VTT
  const srtLines: GameDialogueLine[] = [];
  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0])) continue;

    let timeLineIdx = lines.findIndex((l) => srtVttRangeRegex.test(l));
    if (timeLineIdx === -1) continue;

    const match = lines[timeLineIdx].match(srtVttRangeRegex);
    if (!match) continue;

    const startSec = parseTimestampToSeconds(match[1]);
    const endSec = parseTimestampToSeconds(match[2]);
    const contentRaw = lines.slice(timeLineIdx + 1).join(' ');
    const cleaned = stripSubtitleMarkup(contentRaw);
    if (startSec === null || !cleaned) continue;

    const { speaker, en } = splitSpeakerAndText(cleaned);
    srtLines.push({
      id: `gl_${srtLines.length + 1}`,
      speaker,
      startSec,
      ...(endSec !== null && endSec > startSec ? { endSec } : {}),
      en,
    });
  }

  if (srtLines.length > 0) {
    srtLines.sort((a, b) => a.startSec - b.startSec);
    return finalizeLineEndTimes(srtLines.map((l, idx) => ({ ...l, id: `gl_${idx + 1}` })));
  }

  // 2. Thử phân tích YouTube transcript dán tay (dòng mốc thời gian riêng hoặc "0:12 câu thoại")
  const rawLines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const ytLines: GameDialogueLine[] = [];
  const standaloneTimeRegex = /^(\d{1,2}:\d{2}(?::\d{2})?)$/;
  const inlineTimeRegex = /^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/;

  let pendingTime: number | null = null;
  for (const line of rawLines) {
    const standalone = line.match(standaloneTimeRegex);
    if (standalone) {
      pendingTime = parseTimestampToSeconds(standalone[1]);
      continue;
    }

    const inline = line.match(inlineTimeRegex);
    if (inline) {
      const sec = parseTimestampToSeconds(inline[1]);
      if (sec !== null) {
        const { speaker, en } = splitSpeakerAndText(stripSubtitleMarkup(inline[2]));
        if (en) {
          ytLines.push({
            id: `gl_${ytLines.length + 1}`,
            speaker,
            startSec: sec,
            en,
          });
        }
        pendingTime = null;
        continue;
      }
    }

    if (pendingTime !== null) {
      const { speaker, en } = splitSpeakerAndText(stripSubtitleMarkup(line));
      if (en) {
        ytLines.push({
          id: `gl_${ytLines.length + 1}`,
          speaker,
          startSec: pendingTime,
          en,
        });
      }
      pendingTime = null;
    } else if (ytLines.length > 0) {
      const extra = stripSubtitleMarkup(line);
      if (extra) {
        const last = ytLines[ytLines.length - 1];
        const parsedExtra = splitSpeakerAndText(extra);
        if (parsedExtra.speaker !== 'Nhân vật') {
          ytLines.push({
            id: `gl_${ytLines.length + 1}`,
            speaker: parsedExtra.speaker,
            startSec: Math.round((last.startSec + 0.5) * 100) / 100,
            en: parsedExtra.en,
          });
        } else {
          last.en = `${last.en} ${extra}`.trim();
        }
      }
    }
  }

  if (ytLines.length > 0) {
    ytLines.sort((a, b) => a.startSec - b.startSec);
    return finalizeLineEndTimes(ytLines.map((l, idx) => ({ ...l, id: `gl_${idx + 1}` })));
  }

  // 3. Fallback văn bản thường (mỗi dòng 1 câu thoại)
  return rawLines.map((line, idx) => {
    const { speaker, en } = splitSpeakerAndText(stripSubtitleMarkup(line));
    return {
      id: `gl_${idx + 1}`,
      speaker,
      startSec: idx * 5,
      endSec: (idx + 1) * 5,
      en,
    };
  });
}

/**
 * Làm sạch tiêu đề video YouTube để tăng tỷ lệ tìm trúng trên LRCLIB.
 */
export function cleanSongQueryForLrclib(raw: string): string {
  return raw
    .replace(/\([^)]*(official|video|audio|lyric|lyrics|mv|hd|4k|remaster|live|version)[^)]*\)/gi, ' ')
    .replace(/\[[^\]]*(official|video|audio|lyric|lyrics|mv|hd|4k|remaster|live|version)[^\]]*\]/gi, ' ')
    .replace(/\b(official music video|official video|official audio|lyric video|lyrics)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tách tiêu đề YouTube dạng "Adele - Someone Like You" thành tên ca sĩ & tên bài hát.
 */
export function splitYouTubeSongTitle(
  rawTitle: string,
  authorName?: string
): { title: string; artist: string } {
  const cleaned = cleanSongQueryForLrclib(rawTitle);
  const dashIdx = cleaned.indexOf(' - ');
  if (dashIdx > 0) {
    const artist = cleaned.slice(0, dashIdx).trim();
    const title = cleaned.slice(dashIdx + 3).trim();
    if (artist && title) {
      return { title, artist };
    }
  }
  const fallbackArtist = (authorName || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  return {
    title: cleaned || rawTitle.trim(),
    artist: fallbackArtist,
  };
}

async function queryLrclibEndpoint(params: URLSearchParams): Promise<LrclibSearchResult[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`LRCLIB trả về lỗi (${res.status}). Hãy thử lại hoặc dán lời thủ công.`);
    }
    const data = (await res.json()) as LrclibSearchResult[];
    return Array.isArray(data) ? data : [];
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Tìm lời bài hát có mốc thời gian từ kho LRCLIB miễn phí (hỗ trợ tìm chặt + fallback tìm mờ).
 */
export async function fetchLyricsFromLrclib(
  query: string,
  artist?: string
): Promise<LrclibSearchResult[]> {
  const q = cleanSongQueryForLrclib(query);
  const a = (artist || '').trim();
  if (!q && !a) {
    throw new Error('Vui lòng nhập tên bài hát hoặc ca sĩ để tìm lời.');
  }

  try {
    let data: LrclibSearchResult[] = [];
    if (q && a) {
      const strictParams = new URLSearchParams();
      strictParams.set('track_name', q);
      strictParams.set('artist_name', a);
      data = await queryLrclibEndpoint(strictParams);
    }

    // Fallback tìm mờ bằng ?q=... nếu tìm chặt không ra hoặc chỉ có 1 trường
    if (data.length === 0) {
      const fuzzyParams = new URLSearchParams();
      fuzzyParams.set('q', [q, a].filter(Boolean).join(' '));
      data = await queryLrclibEndpoint(fuzzyParams);
    }

    // Nếu vẫn rỗng và có cả q + a, thử tìm chỉ theo tên bài hát q
    if (data.length === 0 && q && a) {
      const titleOnlyParams = new URLSearchParams();
      titleOnlyParams.set('q', q);
      data = await queryLrclibEndpoint(titleOnlyParams);
    }

    return [...data].sort((x, y) => {
      const xHasSync = x.syncedLyrics ? 1 : 0;
      const yHasSync = y.syncedLyrics ? 1 : 0;
      return yHasSync - xHasSync;
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Quá thời gian kết nối LRCLIB. Bạn có thể dán lời trực tiếp vào ô bên dưới.');
    }
    throw err instanceof Error
      ? err
      : new Error('Không thể kết nối kho lời LRCLIB. Hãy dán lời thủ công.');
  }
}

export interface YouTubeMetadataResult {
  videoId: string;
  title: string;
  authorName: string;
  lrcText: string;
  transcriptText: string;
  hasCaptions: boolean;
  message?: string;
}

function formatLrcTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const mm = Math.floor(safe / 60);
  const ss = (safe % 60).toFixed(2).padStart(5, '0');
  return `[${String(mm).padStart(2, '0')}:${ss}]`;
}

/**
 * Tự động lấy tiêu đề video & phụ đề (CC) từ YouTube qua /api/youtube-transcript (kèm fallback noembed).
 */
export async function fetchYouTubeMetadataAndCaptions(
  youtubeInput: string
): Promise<YouTubeMetadataResult> {
  const videoId = extractYouTubeId(youtubeInput);
  if (!videoId) {
    throw new Error('Link YouTube hoặc Video ID (11 ký tự) chưa hợp lệ.');
  }

  // 1. Thử gọi Vercel Serverless Function /api/youtube-transcript
  try {
    const res = await fetch(`/api/youtube-transcript?videoId=${encodeURIComponent(videoId)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as {
        ok?: boolean;
        title?: string;
        authorName?: string;
        lines?: Array<{ startSec: number; endSec?: number; text: string }>;
        message?: string;
      };
      const lines = Array.isArray(json.lines) ? json.lines : [];
      const lrcText = lines.map((l) => `${formatLrcTimestamp(l.startSec)} ${l.text}`).join('\n');
      const transcriptText = lines.map((l) => `${formatSeconds(l.startSec)} ${l.text}`).join('\n');
      return {
        videoId,
        title: (json.title || '').trim(),
        authorName: (json.authorName || '').trim(),
        lrcText,
        transcriptText,
        hasCaptions: lines.length > 0,
        message: json.message,
      };
    }
  } catch {
    // Fallback xuống noembed bên dưới khi chạy local vite dev
  }

  // 2. Fallback noembed (chỉ lấy tiêu đề + tên kênh, không cần backend)
  try {
    const noembedRes = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`
    );
    if (noembedRes.ok) {
      const data = (await noembedRes.json()) as { title?: string; author_name?: string };
      return {
        videoId,
        title: typeof data.title === 'string' ? data.title.trim() : '',
        authorName: typeof data.author_name === 'string' ? data.author_name.trim() : '',
        lrcText: '',
        transcriptText: '',
        hasCaptions: false,
        message: 'Đã lấy tên video từ YouTube. Hãy bấm Tìm lời / dán transcript hoặc Lưu ngay để xem video trước.',
      };
    }
  } catch {
    // ignore
  }

  return {
    videoId,
    title: '',
    authorName: '',
    lrcText: '',
    transcriptText: '',
    hasCaptions: false,
    message: 'Không tự kéo được phụ đề. Bạn vẫn có thể Lưu ngay để xem video hoặc dán transcript thủ công.',
  };
}

const CLOZE_STOPWORDS = new Set([
  'that',
  'this',
  'with',
  'from',
  'your',
  'have',
  'just',
  'they',
  'what',
  'when',
  'will',
  'been',
  'were',
  'there',
  'their',
  'about',
  'would',
  'could',
  'should',
  'into',
  'then',
  'than',
  'them',
  'some',
  'only',
  'more',
  'very',
]);

export function normalizeClozeWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z']/g, '').trim();
}

export function isClozeAnswerMatch(userInput: string, expected: string): boolean {
  const u = normalizeClozeWord(userInput);
  const e = normalizeClozeWord(expected);
  return Boolean(u) && u === e;
}

/**
 * Tạo bài tập điền chỗ trống (Cloze) từ danh sách câu hát hoặc thoại game.
 */
export function buildClozeExercise(
  lines: Array<{ id: string; startSec: number; endSec?: number; en: string; vi?: string; speaker?: string }>,
  maxQuestions = 5
): ClozeQuestion[] {
  const questions: ClozeQuestion[] = [];
  if (lines.length === 0) return questions;

  // Chọn rải đều các dòng trong bài để đa dạng câu hỏi
  const step = Math.max(1, Math.floor(lines.length / maxQuestions));
  const candidateIndices: number[] = [];
  for (let i = 0; i < lines.length && candidateIndices.length < maxQuestions * 2; i += step) {
    candidateIndices.push(i);
  }
  for (let i = 0; i < lines.length && candidateIndices.length < lines.length; i++) {
    if (!candidateIndices.includes(i)) candidateIndices.push(i);
  }

  for (const idx of candidateIndices) {
    if (questions.length >= maxQuestions) break;
    const line = lines[idx];
    const tokens = line.en.split(/\s+/);
    if (tokens.length < 3) continue;

    // Tìm từ dài >= 4 ký tự không nằm trong stopwords
    let bestTokenIdx = -1;
    let bestScore = -1;
    for (let t = 0; t < tokens.length; t++) {
      const clean = tokens[t].replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
      if (clean.length < 4 || !/^[a-zA-Z]+$/.test(clean)) continue;
      const lower = clean.toLowerCase();
      const score = (CLOZE_STOPWORDS.has(lower) ? 0 : 10) + clean.length;
      if (score > bestScore) {
        bestScore = score;
        bestTokenIdx = t;
      }
    }

    if (bestTokenIdx === -1) continue;
    const rawToken = tokens[bestTokenIdx];
    const match = rawToken.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
    if (!match) continue;

    const [, prefix, answer, suffix] = match;

    questions.push({
      id: `cloze_${line.id}_${bestTokenIdx}`,
      lineId: line.id,
      startSec: line.startSec,
      endSec: line.endSec ?? line.startSec + 5,
      beforeBlank: prefix ? `${tokens.slice(0, bestTokenIdx).join(' ')} ${prefix}`.trim() : tokens.slice(0, bestTokenIdx).join(' '),
      afterBlank: suffix ? `${suffix} ${tokens.slice(bestTokenIdx + 1).join(' ')}`.trim() : tokens.slice(bestTokenIdx + 1).join(' '),
      answer,
      fullLine: line.en,
      vi: line.vi,
      speaker: line.speaker,
    });
  }

  return questions;
}
