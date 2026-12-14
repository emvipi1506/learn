interface CaptionLine {
  startSec: number;
  endSec: number;
  text: string;
}

interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

function extractId(raw: string): string | null {
  const trimmed = raw.trim();
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;
  const match = trimmed.match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson3Captions(rawJson: string): CaptionLine[] {
  const data = JSON.parse(rawJson) as {
    events?: Array<{
      tStartMs?: number;
      dDurationMs?: number;
      segs?: Array<{ utf8?: string }>;
    }>;
  };
  if (!Array.isArray(data.events)) return [];

  const lines: CaptionLine[] = [];
  for (const ev of data.events) {
    if (!Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number') continue;
    const text = decodeHtmlEntities(ev.segs.map((s) => s.utf8 || '').join(''));
    if (!text) continue;
    const startSec = Math.round((ev.tStartMs / 1000) * 100) / 100;
    const durSec = typeof ev.dDurationMs === 'number' && ev.dDurationMs > 0 ? ev.dDurationMs / 1000 : 4;
    const endSec = Math.round((startSec + durSec) * 100) / 100;
    lines.push({ startSec, endSec, text });
  }
  return lines;
}

function parseXmlCaptions(xml: string): CaptionLine[] {
  const lines: CaptionLine[] = [];
  const regex = /<text\s+start="([^"]+)"(?:\s+dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const startSec = Math.round(Number(match[1]) * 100) / 100;
    const dur = Number(match[2] || 4);
    const text = decodeHtmlEntities(match[3].replace(/<[^>]+>/g, ''));
    if (!Number.isFinite(startSec) || !text) continue;
    const endSec = Math.round((startSec + (Number.isFinite(dur) && dur > 0 ? dur : 4)) * 100) / 100;
    lines.push({ startSec, endSec, text });
  }
  return lines;
}

async function fetchOembedMeta(videoId: string): Promise<{ title: string; authorName: string }> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return { title: '', authorName: '' };
    const data = (await res.json()) as { title?: string; author_name?: string };
    return {
      title: typeof data.title === 'string' ? data.title.trim() : '',
      authorName: typeof data.author_name === 'string' ? data.author_name.trim() : '',
    };
  } catch {
    return { title: '', authorName: '' };
  }
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const rawParam = Array.isArray(req.query?.videoId)
    ? req.query?.videoId[0]
    : req.query?.videoId || (Array.isArray(req.query?.url) ? req.query?.url[0] : req.query?.url) || '';

  const videoId = extractId(String(rawParam));
  if (!videoId) {
    res.status(400).json({ ok: false, error: 'Video ID YouTube không hợp lệ.' });
    return;
  }

  const oembed = await fetchOembedMeta(videoId);

  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!pageRes.ok) {
      res.status(200).json({
        ok: true,
        videoId,
        title: oembed.title,
        authorName: oembed.authorName,
        lines: [],
        source: 'oembed-only',
        message: 'YouTube tạm hạn chế truy cập trang video. Bạn vẫn có thể lưu video hoặc dán transcript thủ công.',
      });
      return;
    }

    const html = await pageRes.text();
    const captionMatch = html.match(/"captionTracks":(\[.*?\])(?=,"audioTracks"|,"translationLanguages"|,"defaultAudioTrackIndex")/);

    if (!captionMatch) {
      res.status(200).json({
        ok: true,
        videoId,
        title: oembed.title,
        authorName: oembed.authorName,
        lines: [],
        source: 'oembed-only',
        message: 'Video này không có phụ đề (CC) công khai hoặc YouTube yêu cầu xác minh. Bạn vẫn có thể lưu video hoặc dán transcript.',
      });
      return;
    }

    const tracks = JSON.parse(captionMatch[1]) as Array<{
      baseUrl?: string;
      languageCode?: string;
      kind?: string;
    }>;

    // Ưu tiên phụ đề tiếng Anh thủ công, rồi tới auto-generated tiếng Anh, cuối cùng là track đầu tiên
    const picked =
      tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode?.startsWith('en')) ||
      tracks[0];

    if (!picked?.baseUrl) {
      res.status(200).json({
        ok: true,
        videoId,
        title: oembed.title,
        authorName: oembed.authorName,
        lines: [],
        source: 'oembed-only',
        message: 'Không tìm thấy track phụ đề khả dụng.',
      });
      return;
    }

    const jsonUrl = `${picked.baseUrl}&fmt=json3`;
    const capRes = await fetch(jsonUrl, { signal: AbortSignal.timeout(8000) });
    let lines: CaptionLine[] = [];
    if (capRes.ok) {
      const capText = await capRes.text();
      if (capText.trim().startsWith('{')) {
        lines = parseJson3Captions(capText);
      } else {
        lines = parseXmlCaptions(capText);
      }
    }

    res.status(200).json({
      ok: true,
      videoId,
      title: oembed.title,
      authorName: oembed.authorName,
      lines,
      source: lines.length > 0 ? 'youtube-captions' : 'oembed-only',
      ...(lines.length === 0
        ? { message: 'Video có track phụ đề nhưng dữ liệu trống. Bạn vẫn có thể lưu video hoặc dán transcript thủ công.' }
        : {}),
    });
  } catch {
    res.status(200).json({
      ok: true,
      videoId,
      title: oembed.title,
      authorName: oembed.authorName,
      lines: [],
      source: 'oembed-only',
      message: 'Không thể tự kéo phụ đề từ YouTube lúc này. Bạn vẫn có thể lưu video ngay hoặc dán transcript.',
    });
  }
}
