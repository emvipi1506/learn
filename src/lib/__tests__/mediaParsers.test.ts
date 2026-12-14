import { describe, expect, it } from 'vitest';
import {
  buildClozeExercise,
  cleanSongQueryForLrclib,
  extractYouTubeId,
  formatSeconds,
  isClozeAnswerMatch,
  parseLrcLyrics,
  parseTimestampToSeconds,
  parseTranscriptToLines,
  splitYouTubeSongTitle,
} from '../mediaParsers';
import { BUILTIN_MUSIC_TRACKS } from '../../data/musicSamples';
import { BUILTIN_GAME_SCENES } from '../../data/gameScenes';
import { computeSyncDelta, hasAnySyncDelta } from '../syncDiff';
import { applyXpGain, createFreshDaily, mergePersistedStates, type PersistedState } from '../syncMerge';

function makeMinimalState(): PersistedState {
  return {
    profile: {
      id: 'u1',
      displayName: 'Test',
      currentBand: 4.5,
      targetBand: 6.5,
      dailyMinutes: 60,
      xp: 100,
      level: 2,
      streakDays: 3,
      lastStudyDate: '2026-12-14',
      currentAct: 2,
      placementCompleted: true,
      skillBands: { listening: 4.5, reading: 4.5, writing: 4.0, speaking: 4.0 },
    },
    lessonProgress: {},
    vocabSRS: {},
    savedVocabIds: [],
    starterSeeded: true,
    customVocab: [],
    deletedCustomVocabIds: [],
    submissions: [],
    daily: createFreshDaily('2026-12-14'),
    updatedAt: '2026-12-14T00:00:00.000Z',
  };
}

describe('Trình trích xuất YouTube ID & mốc thời gian (mediaParsers.ts)', () => {
  it('nhận diện đúng YouTube ID từ mọi định dạng link phổ biến và từ chối link lỗi', () => {
    expect(extractYouTubeId('https://www.youtube.com/watch?v=hLQl3WQQoQ0')).toBe('hLQl3WQQoQ0');
    expect(extractYouTubeId('https://youtu.be/hT_nvWreIhg?t=15')).toBe('hT_nvWreIhg');
    expect(extractYouTubeId('https://www.youtube.com/shorts/c0i88t0Kacs')).toBe('c0i88t0Kacs');
    expect(extractYouTubeId('https://www.youtube.com/embed/dvgZkm1xWPE')).toBe('dvgZkm1xWPE');
    expect(extractYouTubeId('7wtfhZwyrcc')).toBe('7wtfhZwyrcc');
    expect(extractYouTubeId('')).toBeNull();
    expect(extractYouTubeId('https://example.com/video')).toBeNull();
  });

  it('chuyển đổi chính xác mốc thời gian mm:ss, hh:mm:ss và formatSeconds', () => {
    expect(parseTimestampToSeconds('0:12')).toBe(12);
    expect(parseTimestampToSeconds('01:05.50')).toBe(65.5);
    expect(parseTimestampToSeconds('00:01:12,340')).toBe(72.34);
    expect(parseTimestampToSeconds('invalid')).toBeNull();
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(75)).toBe('1:15');
    expect(formatSeconds(3665)).toBe('1:01:05');
  });
});

describe('Phân tích lời LRC & Transcript Game (.srt / .vtt / YouTube)', () => {
  it('phân tích chuẩn file LRC có nhiều mốc thời gian, bỏ qua metadata và tự suy luận endSec', () => {
    const raw = `
[ti:Test Song]
[ar:Artist]
[00:10.00][00:40.00] Hello from the other side
[00:15.50] I must have called a thousand times
`;
    const lines = parseLrcLyrics(raw);
    expect(lines).toHaveLength(3);
    expect(lines[0].startSec).toBe(10);
    expect(lines[0].endSec).toBe(15.5);
    expect(lines[1].startSec).toBe(15.5);
    expect(lines[2].startSec).toBe(40);
    expect(lines[2].en).toBe('Hello from the other side');
  });

  it('fallback văn bản thường khi không có timestamp LRC', () => {
    const lines = parseLrcLyrics('Line one\nLine two');
    expect(lines).toHaveLength(2);
    expect(lines[0].startSec).toBe(0);
    expect(lines[1].startSec).toBe(4);
  });

  it('phân tích được .SRT, .VTT (có thẻ <v Speaker>) và transcript YouTube dán tay', () => {
    const vtt = `WEBVTT

00:12.000 --> 00:15.500
<v Arthur Morgan>I guess I'm afraid.</v>

00:16.000 --> 00:20.000
<v Sister>There is nothing to be afraid of.</v>
`;
    const vttLines = parseTranscriptToLines(vtt);
    expect(vttLines).toHaveLength(2);
    expect(vttLines[0].speaker).toBe('Arthur Morgan');
    expect(vttLines[0].startSec).toBe(12);
    expect(vttLines[1].speaker).toBe('Sister');

    const ytRaw = `
0:12
Kratos: Do not be sorry.
0:18
Be better.
`;
    const ytLines = parseTranscriptToLines(ytRaw);
    expect(ytLines).toHaveLength(2);
    expect(ytLines[0].speaker).toBe('Kratos');
    expect(ytLines[0].en).toBe('Do not be sorry.');
    expect(ytLines[1].speaker).toBe('Nhân vật');
    expect(ytLines[1].startSec).toBe(18);

    const multiLineYt = `
0:12
Arthur: I'm afraid.
Sister: There is nothing to be afraid of.
`;
    const multiLines = parseTranscriptToLines(multiLineYt);
    expect(multiLines).toHaveLength(2);
    expect(multiLines[0].speaker).toBe('Arthur');
    expect(multiLines[1].speaker).toBe('Sister');
    expect(multiLines[1].en).toBe('There is nothing to be afraid of.');
  });

  it('làm sạch và tách tiêu đề YouTube thành tên bài hát & ca sĩ', () => {
    expect(cleanSongQueryForLrclib('Adele - Someone Like You (Official Music Video)')).toBe(
      'Adele - Someone Like You'
    );
    const split = splitYouTubeSongTitle('OneRepublic - Counting Stars [4K Remastered]', 'OneRepublicVEVO');
    expect(split.artist).toBe('OneRepublic');
    expect(split.title).toBe('Counting Stars');
  });
});

describe('Bài tập điền chỗ trống (Cloze) & Dữ liệu mẫu Âm Nhạc / Game AAA', () => {
  it('tạo câu hỏi Cloze và đối chiếu đáp án không phân biệt hoa thường/dấu câu', () => {
    const questions = buildClozeExercise(BUILTIN_MUSIC_TRACKS[0].lines, 4);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions.length).toBeLessThanOrEqual(4);
    const first = questions[0];
    expect(isClozeAnswerMatch(first.answer.toUpperCase(), first.answer)).toBe(true);
    expect(isClozeAnswerMatch(` ${first.answer}. `, first.answer)).toBe(true);
    expect(isClozeAnswerMatch('wrongword', first.answer)).toBe(false);
    expect(buildClozeExercise([], 5)).toEqual([]);
  });

  it('BUILTIN_MUSIC_TRACKS và BUILTIN_GAME_SCENES đầy đủ dữ liệu mẫu hợp lệ', () => {
    expect(BUILTIN_MUSIC_TRACKS.length).toBeGreaterThanOrEqual(3);
    for (const track of BUILTIN_MUSIC_TRACKS) {
      expect(extractYouTubeId(track.youtubeId)).toBe(track.youtubeId);
      expect(track.lines.length).toBeGreaterThan(0);
      expect(track.vocab.length).toBeGreaterThan(0);
    }

    expect(BUILTIN_GAME_SCENES.length).toBeGreaterThanOrEqual(4);
    for (const scene of BUILTIN_GAME_SCENES) {
      expect(extractYouTubeId(scene.youtubeId)).toBe(scene.youtubeId);
      expect(scene.lines.length).toBeGreaterThan(0);
      expect(scene.vocab.length).toBeGreaterThan(0);
    }
  });
});

describe('Đồng bộ 2 chiều & Delta Push cho customMusicTracks / customGameScenes', () => {
  it('hợp nhất bài hát/cutscene tự thêm và tôn trọng tombstone deletedMediaIds', () => {
    const local = makeMinimalState();
    local.customMusicTracks = [
      { ...BUILTIN_MUSIC_TRACKS[0], id: 'm_local', isCustom: true, updatedAt: '2026-12-14T02:00:00.000Z' },
      { ...BUILTIN_MUSIC_TRACKS[1], id: 'm_deleted', isCustom: true, updatedAt: '2026-12-14T01:00:00.000Z' },
    ];
    local.deletedMediaIds = [];

    const cloud = makeMinimalState();
    cloud.customMusicTracks = [
      { ...BUILTIN_MUSIC_TRACKS[1], id: 'm_deleted', isCustom: true, updatedAt: '2026-12-14T01:00:00.000Z' },
      { ...BUILTIN_MUSIC_TRACKS[2], id: 'm_cloud', isCustom: true, updatedAt: '2026-12-14T03:00:00.000Z' },
    ];
    cloud.deletedMediaIds = ['m_deleted'];

    const merged = mergePersistedStates(local, cloud, { today: '2026-12-14' });
    const ids = (merged.customMusicTracks || []).map((t) => t.id);
    expect(ids).toContain('m_local');
    expect(ids).toContain('m_cloud');
    expect(ids).not.toContain('m_deleted');

    const delta = computeSyncDelta(local, merged);
    expect(hasAnySyncDelta(delta)).toBe(true);
    expect(delta.changedMusicTracks.map((t) => t.id)).toContain('m_cloud');
  });

  it('applyXpGain cộng XP và giữ nguyên ước lượng Band IELTS (skillBands, currentBand)', () => {
    const base = makeMinimalState().profile;
    const updated = applyXpGain(base, 50, '2026-12-14');
    expect(updated.xp).toBe(150);
    expect(updated.currentBand).toBe(base.currentBand);
    expect(updated.skillBands).toEqual(base.skillBands);
  });
});
