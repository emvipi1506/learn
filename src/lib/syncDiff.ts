// d:\App\english\src\lib\syncDiff.ts
// TypeScript / syncDiff.ts / Browser & Vitest / Differential Cloud Push Computation

import { isValidUuid, type PersistedState } from './syncMerge';
import type {
  GameScene,
  LessonProgressRecord,
  MusicTrack,
  PracticeSubmission,
  VocabItem,
  VocabSRSState,
} from '../types';

export interface SyncDelta {
  profileChanged: boolean;
  changedLessons: LessonProgressRecord[];
  changedVocabSRS: VocabSRSState[];
  changedCustomVocab: VocabItem[];
  changedMusicTracks: MusicTrack[];
  changedGameScenes: GameScene[];
  dailyChanged: boolean;
  changedSubmissions: PracticeSubmission[];
}

function sameStringArray(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function isSameProfilePayload(base: PersistedState, next: PersistedState): boolean {
  const bp = base.profile;
  const np = next.profile;
  return (
    bp.displayName === np.displayName &&
    bp.currentBand === np.currentBand &&
    bp.targetBand === np.targetBand &&
    bp.dailyMinutes === np.dailyMinutes &&
    bp.xp === np.xp &&
    bp.level === np.level &&
    bp.streakDays === np.streakDays &&
    bp.lastStudyDate === np.lastStudyDate &&
    bp.currentAct === np.currentAct &&
    bp.placementCompleted === np.placementCompleted &&
    bp.skillBands.listening === np.skillBands.listening &&
    bp.skillBands.reading === np.skillBands.reading &&
    bp.skillBands.writing === np.skillBands.writing &&
    bp.skillBands.speaking === np.skillBands.speaking &&
    base.starterSeeded === next.starterSeeded &&
    (base.settingsUpdatedAt ?? '') === (next.settingsUpdatedAt ?? '') &&
    sameStringArray(base.savedVocabIds, next.savedVocabIds) &&
    sameStringArray(base.deletedCustomVocabIds, next.deletedCustomVocabIds) &&
    sameStringArray(base.deletedMediaIds, next.deletedMediaIds)
  );
}

function isSameLessonRecord(a: LessonProgressRecord | undefined, b: LessonProgressRecord): boolean {
  if (!a) return false;
  return (
    a.lessonId === b.lessonId &&
    a.skill === b.skill &&
    a.score === b.score &&
    a.completedAt === b.completedAt
  );
}

function isSameVocabSRS(a: VocabSRSState | undefined, b: VocabSRSState): boolean {
  if (!a) return false;
  return (
    a.wordId === b.wordId &&
    a.easeFactor === b.easeFactor &&
    a.intervalDays === b.intervalDays &&
    a.repetitions === b.repetitions &&
    a.nextReviewAt === b.nextReviewAt &&
    (a.lastReviewedAt ?? '') === (b.lastReviewedAt ?? '')
  );
}

function isSameCustomVocab(a: VocabItem | undefined, b: VocabItem): boolean {
  if (!a) return false;
  return (
    (a.lang ?? 'en') === (b.lang ?? 'en') &&
    (a.lessonNum ?? null) === (b.lessonNum ?? null) &&
    a.word === b.word &&
    a.ipa === b.ipa &&
    (a.romanization ?? '') === (b.romanization ?? '') &&
    a.pos === b.pos &&
    a.meaningVi === b.meaningVi &&
    a.exampleEn === b.exampleEn &&
    a.exampleVi === b.exampleVi &&
    a.act === b.act &&
    a.topic === b.topic &&
    (a.grammarNoteVi ?? '') === (b.grammarNoteVi ?? '') &&
    sameStringArray(a.paraphrases, b.paraphrases)
  );
}

function isSameDaily(base: PersistedState['daily'], next: PersistedState['daily']): boolean {
  return (
    base.date === next.date &&
    base.minutesStudied === next.minutesStudied &&
    base.vocabReviewed === next.vocabReviewed &&
    base.lessonsCompleted === next.lessonsCompleted &&
    sameStringArray(base.completedQuests, next.completedQuests)
  );
}

/**
 * Tính phần dữ liệu thay đổi (vi sai) giữa bản đã đồng bộ gần nhất (`base`) và trạng thái hiện tại (`next`).
 * Nếu `base === null`, trả về đầy đủ toàn bộ các bảng để đẩy khởi tạo an toàn.
 */
export function computeSyncDelta(base: PersistedState | null, next: PersistedState): SyncDelta {
  const validNextSubmissions = next.submissions.filter((s) => isValidUuid(s.id)).slice(0, 30);

  if (!base) {
    return {
      profileChanged: true,
      changedLessons: Object.values(next.lessonProgress),
      changedVocabSRS: Object.values(next.vocabSRS),
      changedCustomVocab: next.customVocab,
      changedMusicTracks: next.customMusicTracks || [],
      changedGameScenes: next.customGameScenes || [],
      dailyChanged: true,
      changedSubmissions: validNextSubmissions,
    };
  }

  const changedLessons: LessonProgressRecord[] = [];
  for (const [lessonId, rec] of Object.entries(next.lessonProgress)) {
    if (!isSameLessonRecord(base.lessonProgress[lessonId], rec)) {
      changedLessons.push(rec);
    }
  }

  const changedVocabSRS: VocabSRSState[] = [];
  for (const [wordId, card] of Object.entries(next.vocabSRS)) {
    if (!isSameVocabSRS(base.vocabSRS[wordId], card)) {
      changedVocabSRS.push(card);
    }
  }

  const baseCustomById = new Map<string, VocabItem>();
  for (const item of base.customVocab) {
    baseCustomById.set(item.id, item);
  }
  const changedCustomVocab: VocabItem[] = [];
  for (const item of next.customVocab) {
    if (!isSameCustomVocab(baseCustomById.get(item.id), item)) {
      changedCustomVocab.push(item);
    }
  }

  const baseMusicById = new Map<string, MusicTrack>();
  for (const item of base.customMusicTracks || []) {
    baseMusicById.set(item.id, item);
  }
  const changedMusicTracks: MusicTrack[] = [];
  for (const item of next.customMusicTracks || []) {
    const prev = baseMusicById.get(item.id);
    if (!prev || (prev.updatedAt ?? '') !== (item.updatedAt ?? '') || prev.lines.length !== item.lines.length) {
      changedMusicTracks.push(item);
    }
  }

  const baseGameById = new Map<string, GameScene>();
  for (const item of base.customGameScenes || []) {
    baseGameById.set(item.id, item);
  }
  const changedGameScenes: GameScene[] = [];
  for (const item of next.customGameScenes || []) {
    const prev = baseGameById.get(item.id);
    if (!prev || (prev.updatedAt ?? '') !== (item.updatedAt ?? '') || prev.lines.length !== item.lines.length) {
      changedGameScenes.push(item);
    }
  }

  const baseSubmissionIds = new Set(base.submissions.map((s) => s.id));
  const changedSubmissions = validNextSubmissions.filter((s) => !baseSubmissionIds.has(s.id));

  const dailyChanged = !isSameDaily(base.daily, next.daily);
  const anyChildDataChanged =
    changedLessons.length > 0 ||
    changedVocabSRS.length > 0 ||
    changedCustomVocab.length > 0 ||
    changedMusicTracks.length > 0 ||
    changedGameScenes.length > 0 ||
    changedSubmissions.length > 0 ||
    dailyChanged;

  const profileChanged = !isSameProfilePayload(base, next) || anyChildDataChanged;

  return {
    profileChanged,
    changedLessons,
    changedVocabSRS,
    changedCustomVocab,
    changedMusicTracks,
    changedGameScenes,
    dailyChanged,
    changedSubmissions,
  };
}

export function hasAnySyncDelta(delta: SyncDelta): boolean {
  return (
    delta.profileChanged ||
    delta.changedLessons.length > 0 ||
    delta.changedVocabSRS.length > 0 ||
    delta.changedCustomVocab.length > 0 ||
    delta.changedMusicTracks.length > 0 ||
    delta.changedGameScenes.length > 0 ||
    delta.dailyChanged ||
    delta.changedSubmissions.length > 0
  );
}
