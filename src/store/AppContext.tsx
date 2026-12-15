// d:\App\english\src\store\AppContext.tsx
// TypeScript React / AppContext.tsx / Browser PWA / Global State, Delta Cloud Sync & Band Ceiling

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { extractSupabaseErrorMessage, getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { calculateNextSRS, createInitialSRS, type ReviewRating } from '../lib/srs';
import { getSavedGeminiKey, saveGeminiKey } from '../lib/gemini';
import { computeSyncDelta, hasAnySyncDelta } from '../lib/syncDiff';
import {
  applyXpGain,
  computeNewlyCompletedQuestXp,
  createFreshDaily,
  generateSubmissionId,
  getTodayStr,
  mergePersistedStates,
  sanitizeAiFeedback,
  sanitizeImportedState,
  type PersistedState,
} from '../lib/syncMerge';
import { roundIeltsBand } from '../data/roadmap';
import { computeCappedLessonSkillBand, LESSON_ACT_BY_ID } from '../data/lessonIndex';
import { countDueVocabByLang, STARTER_EN_ACT1_IDS, STARTER_KO_IDS } from '../data/vocabIndex';
import type {
  ActNumber,
  DailyProgress,
  GameScene,
  LessonProgressRecord,
  MusicTrack,
  PracticeSubmission,
  SkillBands,
  SkillType,
  StudyLanguage,
  UserProfile,
  VocabItem,
  VocabSRSState,
} from '../types';

const STORAGE_KEY = 'grimoire_ielts_state_v1';
const ACTIVE_LANG_STORAGE_KEY = 'grimoire_active_study_lang';
const PUSH_DEBOUNCE_MS = 1200;

function getSavedStudyLang(): StudyLanguage {
  try {
    return localStorage.getItem(ACTIVE_LANG_STORAGE_KEY) === 'ko' ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

function isMissingProfileColumnError(err: { code?: string; message?: string; details?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42703' || err.code === 'PGRST204') return true;
  const msg = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    msg.includes('schema cache') ||
    msg.includes('deleted_custom_vocab_ids') ||
    msg.includes('deleted_media_ids') ||
    msg.includes('settings_updated_at')
  );
}

function isMissingMediaTableError(err: { code?: string; message?: string; details?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  const msg = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return msg.includes('user_media_items') && (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('not found'));
}

function getDefaultState(): PersistedState {
  const today = getTodayStr();
  return {
    profile: {
      id: 'local-guest',
      displayName: 'Học Giả Khởi Nguyên',
      currentBand: 3.0,
      targetBand: 6.5,
      dailyMinutes: 120,
      xp: 45,
      level: 1,
      streakDays: 1,
      lastStudyDate: today,
      currentAct: 1,
      placementCompleted: false,
      skillBands: {
        listening: 3.0,
        reading: 3.0,
        writing: 2.5,
        speaking: 2.5,
      },
    },
    lessonProgress: {},
    vocabSRS: {},
    savedVocabIds: [...STARTER_EN_ACT1_IDS, ...STARTER_KO_IDS],
    starterSeeded: true,
    customVocab: [],
    deletedCustomVocabIds: [],
    submissions: [],
    daily: {
      date: today,
      minutesStudied: 0,
      vocabReviewed: 0,
      lessonsCompleted: 0,
      completedQuests: ['quest_streak'],
    },
  };
}

function rolloverDailyIfNeeded(prev: PersistedState, today: string = getTodayStr()): PersistedState {
  if (prev.daily?.date === today) {
    if (!prev.daily.completedQuests.includes('quest_streak')) {
      const nextQuests = [...prev.daily.completedQuests, 'quest_streak'];
      const questBonus = computeNewlyCompletedQuestXp(prev.daily.completedQuests, nextQuests);
      return {
        ...prev,
        profile: applyXpGain(prev.profile, questBonus, today),
        daily: {
          ...prev.daily,
          completedQuests: nextQuests,
        },
      };
    }
    return prev;
  }

  // Sang ngày mới: chỉ cập nhật daily & điểm danh (+25 XP), không làm mới settingsUpdatedAt/updatedAt
  const fresh = createFreshDaily(today);
  const nextQuests = ['quest_streak'];
  const questBonus = computeNewlyCompletedQuestXp([], nextQuests);

  return {
    ...prev,
    profile: applyXpGain(prev.profile, questBonus, today),
    daily: {
      ...fresh,
      completedQuests: nextQuests,
    },
  };
}

function loadLocalState(): PersistedState {
  const fallback = getDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const today = getTodayStr();

    const alreadySeeded = parsed.starterSeeded === true;
    let savedVocabIds: string[];
    if (Array.isArray(parsed.savedVocabIds)) {
      if (alreadySeeded) {
        savedVocabIds = parsed.savedVocabIds;
      } else {
        const hasSejong1Card = parsed.savedVocabIds.some((id) => id.startsWith('ko_s1_'));
        savedVocabIds = hasSejong1Card
          ? parsed.savedVocabIds
          : [...parsed.savedVocabIds, ...STARTER_KO_IDS];
      }
    } else {
      savedVocabIds = fallback.savedVocabIds;
    }

    const baseState: PersistedState = {
      profile: {
        ...fallback.profile,
        ...(parsed.profile || {}),
        skillBands: {
          ...fallback.profile.skillBands,
          ...(parsed.profile?.skillBands || {}),
        },
      },
      lessonProgress: parsed.lessonProgress || {},
      vocabSRS: parsed.vocabSRS || {},
      savedVocabIds,
      starterSeeded: true,
      customVocab: Array.isArray(parsed.customVocab) ? parsed.customVocab : [],
      deletedCustomVocabIds: Array.isArray(parsed.deletedCustomVocabIds)
        ? parsed.deletedCustomVocabIds.filter((id): id is string => typeof id === 'string')
        : [],
      customMusicTracks: Array.isArray(parsed.customMusicTracks) ? parsed.customMusicTracks : [],
      customGameScenes: Array.isArray(parsed.customGameScenes) ? parsed.customGameScenes : [],
      deletedMediaIds: Array.isArray(parsed.deletedMediaIds)
        ? parsed.deletedMediaIds.filter((id): id is string => typeof id === 'string')
        : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      daily: parsed.daily && typeof parsed.daily.date === 'string' ? parsed.daily : fallback.daily,
      ...(typeof parsed.settingsUpdatedAt === 'string' ? { settingsUpdatedAt: parsed.settingsUpdatedAt } : {}),
      ...(typeof parsed.updatedAt === 'string' ? { updatedAt: parsed.updatedAt } : {}),
    };

    return rolloverDailyIfNeeded(baseState, today);
  } catch {
    return fallback;
  }
}

interface AppContextValue {
  profile: UserProfile;
  lessonProgress: Record<string, LessonProgressRecord>;
  vocabSRS: Record<string, VocabSRSState>;
  savedVocabIds: string[];
  customVocab: VocabItem[];
  customMusicTracks: MusicTrack[];
  customGameScenes: GameScene[];
  submissions: PracticeSubmission[];
  daily: DailyProgress;
  activeStudyLang: StudyLanguage;
  setActiveStudyLang: (lang: StudyLanguage) => void;
  dueVocabCount: number;
  dueVocabByLang: { en: number; ko: number };
  geminiApiKey: string;
  setGeminiApiKey: (key: string) => void;
  cloudConfigured: boolean;
  cloudUserEmail: string | null;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';
  syncMessage: string;
  signInCloud: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  signUpCloud: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; message: string }>;
  signOutCloud: () => Promise<void>;
  syncNow: () => Promise<void>;
  updateProfileSettings: (
    patch: Partial<Pick<UserProfile, 'displayName' | 'dailyMinutes' | 'targetBand' | 'currentAct'>>
  ) => void;
  completePlacement: (band: number, skillBands: SkillBands, recommendedAct: ActNumber) => void;
  completeLesson: (
    lessonId: string,
    skill: SkillType,
    score: number,
    xpReward: number,
    studyMinutes?: number,
    options?: { updateBand?: boolean }
  ) => void;
  reviewVocabCard: (wordId: string, rating: ReviewRating) => void;
  toggleSavedVocab: (wordId: string) => void;
  setBatchSavedVocab: (wordIds: string[], save: boolean) => void;
  addCustomVocab: (item: Omit<VocabItem, 'id' | 'isCustom'>) => VocabItem;
  deleteCustomVocab: (wordId: string) => void;
  upsertCustomMusicTrack: (track: MusicTrack) => MusicTrack;
  deleteCustomMusicTrack: (trackId: string) => void;
  upsertCustomGameScene: (scene: GameScene) => GameScene;
  deleteCustomGameScene: (sceneId: string) => void;
  awardRealWorldXp: (xpReward: number, studyMinutes?: number) => void;
  addPracticeSubmission: (submission: Omit<PracticeSubmission, 'id' | 'createdAt'>) => void;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => { ok: boolean; message: string };
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(() => loadLocalState());
  const stateRef = useRef<PersistedState>(state);
  stateRef.current = state;

  const [activeStudyLang, setActiveStudyLangState] = useState<StudyLanguage>(() => getSavedStudyLang());
  const setActiveStudyLang = useCallback((lang: StudyLanguage) => {
    setActiveStudyLangState(lang);
    try {
      localStorage.setItem(ACTIVE_LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, []);

  const [dueCheckMs, setDueCheckMs] = useState<number>(() => Date.now());
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>(() => getSavedGeminiKey());
  const [cloudUserId, setCloudUserId] = useState<string | null>(null);
  const cloudUserIdRef = useRef<string | null>(null);
  cloudUserIdRef.current = cloudUserId;

  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const cloudUserEmailRef = useRef<string | null>(null);
  cloudUserEmailRef.current = cloudUserEmail;

  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [syncMessage, setSyncMessage] = useState<string>(
    isSupabaseConfigured ? 'Sẵn sàng đăng nhập đồng bộ đám mây' : 'Chế độ Khách (Lưu trên thiết bị)'
  );

  const syncInFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const lastAuthUserRef = useRef<string | null>(null);
  const pushBusyRef = useRef(false);
  const queuedPushRef = useRef<{ userId: string; snapshot: PersistedState } | null>(null);
  const pushLoopPromiseRef = useRef<Promise<boolean> | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const pendingSnapshotRef = useRef<{ userId: string; snapshot: PersistedState } | null>(null);
  const lastSyncedByUserRef = useRef<{ userId: string; snapshot: PersistedState } | null>(null);
  const legacyProfileSchemaRef = useRef(false);
  const legacyMediaTableMissingRef = useRef(false);

  const commitState = useCallback((next: PersistedState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  // Tự động lưu cục bộ mỗi khi state thay đổi
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const dueVocabByLang = useMemo(
    () => countDueVocabByLang(state.savedVocabIds, state.vocabSRS, state.customVocab, dueCheckMs),
    [state.savedVocabIds, state.vocabSRS, state.customVocab, dueCheckMs]
  );
  const dueVocabByLangRef = useRef(dueVocabByLang);
  dueVocabByLangRef.current = dueVocabByLang;

  // Chỉ kích hoạt cập nhật state khi số lượng thẻ đến hạn thực sự thay đổi (chống re-render thừa toàn ứng dụng)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      const nextCounts = countDueVocabByLang(
        stateRef.current.savedVocabIds,
        stateRef.current.vocabSRS,
        stateRef.current.customVocab,
        now
      );
      if (
        nextCounts.en !== dueVocabByLangRef.current.en ||
        nextCounts.ko !== dueVocabByLangRef.current.ko
      ) {
        setDueCheckMs(now);
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const clearScheduledPush = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingSnapshotRef.current = null;
  }, []);

  const executeSinglePush = useCallback(async (userId: string, snapshot: PersistedState): Promise<boolean> => {
    if (!isSupabaseConfigured) return false;
    const supabase = await getSupabaseClient();
    if (!supabase) {
      setSyncStatus('error');
      setSyncMessage('Không thể khởi tạo kết nối Supabase (đang dùng bản lưu cục bộ)');
      return false;
    }

    const baseline =
      lastSyncedByUserRef.current?.userId === userId ? lastSyncedByUserRef.current.snapshot : null;
    const delta = computeSyncDelta(baseline, snapshot);

    if (!hasAnySyncDelta(delta)) {
      lastSyncAtRef.current = Date.now();
      setSyncStatus('synced');
      setSyncMessage(
        `Đã đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
      );
      return true;
    }

    setSyncStatus('syncing');
    try {
      const tasks: Promise<{ error: { code?: string; message?: string; details?: string } | null }>[] = [];

      if (delta.profileChanged) {
        const pushProfile = async () => {
          const baseProfilePayload = {
            id: userId,
            display_name: snapshot.profile.displayName,
            current_band: snapshot.profile.currentBand,
            target_band: snapshot.profile.targetBand,
            daily_minutes: snapshot.profile.dailyMinutes,
            xp: snapshot.profile.xp,
            level: snapshot.profile.level,
            streak_days: snapshot.profile.streakDays,
            last_study_date: snapshot.profile.lastStudyDate,
            current_act: snapshot.profile.currentAct,
            placement_completed: snapshot.profile.placementCompleted,
            skill_bands: snapshot.profile.skillBands,
            saved_vocab_ids: snapshot.savedVocabIds,
            starter_seeded: snapshot.starterSeeded,
            updated_at: snapshot.updatedAt || new Date().toISOString(),
          };

          let profileRes = legacyProfileSchemaRef.current
            ? await supabase.from('profiles').upsert(baseProfilePayload)
            : await supabase.from('profiles').upsert({
                ...baseProfilePayload,
                deleted_custom_vocab_ids: snapshot.deletedCustomVocabIds || [],
                deleted_media_ids: snapshot.deletedMediaIds || [],
                settings_updated_at: snapshot.settingsUpdatedAt || null,
              });

          if (
            profileRes.error &&
            !legacyProfileSchemaRef.current &&
            isMissingProfileColumnError(profileRes.error)
          ) {
            legacyProfileSchemaRef.current = true;
            profileRes = await supabase.from('profiles').upsert(baseProfilePayload);
          }
          return { error: profileRes.error };
        };
        tasks.push(pushProfile());
      }

      if (delta.changedLessons.length > 0) {
        const lessonRows = delta.changedLessons.map((l) => ({
          user_id: userId,
          lesson_id: l.lessonId,
          skill: l.skill,
          score: l.score,
          completed_at: l.completedAt,
        }));
        tasks.push(
          Promise.resolve(
            supabase.from('lesson_progress').upsert(lessonRows, { onConflict: 'user_id,lesson_id' })
          )
        );
      }

      if (delta.changedVocabSRS.length > 0) {
        const vocabRows = delta.changedVocabSRS.map((v) => ({
          user_id: userId,
          word_id: v.wordId,
          ease_factor: v.easeFactor,
          interval_days: v.intervalDays,
          repetitions: v.repetitions,
          next_review_at: v.nextReviewAt,
          last_reviewed_at: v.lastReviewedAt || null,
        }));
        tasks.push(
          Promise.resolve(
            supabase.from('vocab_cards').upsert(vocabRows, { onConflict: 'user_id,word_id' })
          )
        );
      }

      if (delta.changedCustomVocab.length > 0) {
        const customRows = delta.changedCustomVocab.map((c) => ({
          user_id: userId,
          word_id: c.id,
          lang: c.lang ?? 'en',
          lesson_num: c.lessonNum ?? null,
          word: c.word,
          ipa: c.ipa,
          romanization: c.romanization ?? null,
          pos: c.pos,
          meaning_vi: c.meaningVi,
          example_en: c.exampleEn,
          example_vi: c.exampleVi,
          paraphrases: c.paraphrases,
          grammar_note_vi: c.grammarNoteVi ?? null,
          act: c.act,
          topic: c.topic,
        }));
        tasks.push(
          Promise.resolve(
            supabase.from('custom_vocab').upsert(customRows, { onConflict: 'user_id,word_id' })
          )
        );
      }

      if (delta.dailyChanged) {
        tasks.push(
          Promise.resolve(
            supabase.from('daily_logs').upsert(
              {
                user_id: userId,
                study_date: snapshot.daily.date,
                minutes_studied: snapshot.daily.minutesStudied,
                vocab_reviewed: snapshot.daily.vocabReviewed,
                lessons_completed: snapshot.daily.lessonsCompleted,
                completed_quests: snapshot.daily.completedQuests,
              },
              { onConflict: 'user_id,study_date' }
            )
          )
        );
      }

      if (delta.changedSubmissions.length > 0) {
        const submissionRows = delta.changedSubmissions.map((s) => ({
          id: s.id,
          user_id: userId,
          skill: s.skill,
          prompt_id: s.promptId,
          prompt_title: s.promptTitle,
          content: s.content,
          band_estimate: s.bandEstimate,
          ai_feedback: s.aiFeedback || null,
          created_at: s.createdAt,
        }));
        tasks.push(
          Promise.resolve(
            supabase.from('practice_submissions').upsert(submissionRows, { onConflict: 'id' })
          )
        );
      }

      if (
        !legacyMediaTableMissingRef.current &&
        (delta.changedMusicTracks.length > 0 || delta.changedGameScenes.length > 0)
      ) {
        const mediaRows = [
          ...delta.changedMusicTracks.map((t) => ({
            user_id: userId,
            media_id: t.id,
            kind: 'music',
            payload: t,
            updated_at: t.updatedAt || new Date().toISOString(),
          })),
          ...delta.changedGameScenes.map((g) => ({
            user_id: userId,
            media_id: g.id,
            kind: 'game',
            payload: g,
            updated_at: g.updatedAt || new Date().toISOString(),
          })),
        ];
        tasks.push(
          Promise.resolve(
            supabase.from('user_media_items').upsert(mediaRows, { onConflict: 'user_id,media_id' })
          ).then((res) => {
            if (res.error && isMissingMediaTableError(res.error)) {
              legacyMediaTableMissingRef.current = true;
              return { error: null };
            }
            return res;
          })
        );
      }

      const results = await Promise.all(tasks);
      for (const res of results) {
        if (res.error) throw res.error;
      }

      lastSyncedByUserRef.current = { userId, snapshot };
      lastSyncAtRef.current = Date.now();
      setSyncStatus('synced');
      setSyncMessage(
        `Đã đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
      );
      return true;
    } catch (err) {
      const detail = extractSupabaseErrorMessage(err);
      setSyncStatus('error');
      setSyncMessage(
        detail
          ? `Lỗi đồng bộ đám mây: ${detail.slice(0, 140)} (vẫn an toàn ở máy)`
          : 'Lỗi đẩy dữ liệu đám mây (vẫn an toàn ở bộ nhớ máy)'
      );
      return false;
    }
  }, []);

  // Hàng đợi tuần tự (coalesce latest snapshot) chống race condition khi nhiều đợt đẩy nối tiếp
  const pushToCloudImmediate = useCallback(
    (userId: string, snapshot: PersistedState): Promise<boolean> => {
      if (!isSupabaseConfigured) return Promise.resolve(false);
      clearScheduledPush();

      if (pushBusyRef.current) {
        queuedPushRef.current = { userId, snapshot };
        return pushLoopPromiseRef.current ?? Promise.resolve(true);
      }

      pushBusyRef.current = true;
      const loopPromise = (async () => {
        let current: { userId: string; snapshot: PersistedState } | null = { userId, snapshot };
        let ok = false;
        try {
          while (current) {
            if (cloudUserIdRef.current !== current.userId) {
              queuedPushRef.current = null;
              if (!cloudUserIdRef.current) {
                setSyncStatus('local');
                setSyncMessage('Chế độ Khách (Lưu trên thiết bị)');
              } else {
                setSyncStatus('local');
              }
              break;
            }
            ok = await executeSinglePush(current.userId, current.snapshot);
            current = queuedPushRef.current;
            queuedPushRef.current = null;
          }
        } finally {
          pushBusyRef.current = false;
          pushLoopPromiseRef.current = null;
        }
        return ok;
      })();

      pushLoopPromiseRef.current = loopPromise;
      return loopPromise;
    },
    [clearScheduledPush, executeSinglePush]
  );

  // Gộp nhịp đẩy 1.2s cho thao tác liên tiếp (như lật chấm SRS nhanh) để tiết kiệm băng thông
  const schedulePush = useCallback(
    (userId: string, snapshot: PersistedState) => {
      if (!isSupabaseConfigured) return;
      pendingSnapshotRef.current = { userId, snapshot };
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        const pending = pendingSnapshotRef.current;
        pendingSnapshotRef.current = null;
        if (pending && cloudUserIdRef.current === pending.userId) {
          void pushToCloudImmediate(pending.userId, pending.snapshot);
        }
      }, PUSH_DEBOUNCE_MS);
    },
    [pushToCloudImmediate]
  );

  const flushPendingPush = useCallback((): Promise<boolean> => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = pendingSnapshotRef.current;
    pendingSnapshotRef.current = null;
    if (pending && cloudUserIdRef.current === pending.userId) {
      return pushToCloudImmediate(pending.userId, pending.snapshot);
    }
    if (pushLoopPromiseRef.current) {
      return pushLoopPromiseRef.current;
    }
    return Promise.resolve(true);
  }, [pushToCloudImmediate]);

  useEffect(() => {
    return () => {
      clearScheduledPush();
    };
  }, [clearScheduledPush]);

  // Luồng đồng bộ 2 chiều an toàn: Pull -> Merge thông minh -> Push vi sai
  const syncBidirectional = useCallback(
    async (
      userId: string,
      email: string | null,
      options?: { pushAfterMerge?: boolean; preferCloudSavedVocab?: boolean }
    ) => {
      if (!isSupabaseConfigured || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncMessage('Đang đồng bộ hai chiều iOS ↔ Windows...');

      try {
        // Hủy timer đang đếm (vì stateRef.current đã chứa thay đổi mới nhất để merge trực tiếp)
        clearScheduledPush();
        if (pushLoopPromiseRef.current) {
          await pushLoopPromiseRef.current;
        }

        const supabase = await getSupabaseClient();
        if (!supabase) {
          setSyncStatus('error');
          setSyncMessage('Không thể khởi tạo kết nối Supabase (đang dùng bản lưu cục bộ)');
          return;
        }

        const today = getTodayStr();
        const [profileRes, lessonsRes, vocabRes, customRes, subsRes, dailyRes, mediaRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
          supabase.from('lesson_progress').select('*').eq('user_id', userId),
          supabase.from('vocab_cards').select('*').eq('user_id', userId),
          supabase.from('custom_vocab').select('*').eq('user_id', userId),
          supabase
            .from('practice_submissions')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('daily_logs')
            .select('*')
            .eq('user_id', userId)
            .eq('study_date', today)
            .maybeSingle(),
          legacyMediaTableMissingRef.current
            ? Promise.resolve({ data: [], error: null })
            : supabase.from('user_media_items').select('*').eq('user_id', userId),
        ]);

        for (const res of [profileRes, lessonsRes, vocabRes, customRes, subsRes, dailyRes]) {
          if (res.error) throw res.error;
        }
        if (mediaRes.error) {
          if (isMissingMediaTableError(mediaRes.error)) {
            legacyMediaTableMissingRef.current = true;
          } else {
            throw mediaRes.error;
          }
        }

        if (cloudUserIdRef.current !== userId) {
          if (!cloudUserIdRef.current) {
            setSyncStatus('local');
            setSyncMessage('Chế độ Khách (Lưu trên thiết bị)');
          } else {
            setSyncStatus('local');
          }
          return;
        }

        const localCurrent = rolloverDailyIfNeeded(stateRef.current, today);

        const cloudProfileData = profileRes.data;
        const cloudProfile: UserProfile | undefined = cloudProfileData
          ? {
              id: userId,
              email: email || undefined,
              displayName: cloudProfileData.display_name || localCurrent.profile.displayName,
              currentBand: Number(cloudProfileData.current_band) || localCurrent.profile.currentBand,
              targetBand: Number(cloudProfileData.target_band) || localCurrent.profile.targetBand,
              dailyMinutes: Number(cloudProfileData.daily_minutes) || localCurrent.profile.dailyMinutes,
              xp: Number(cloudProfileData.xp) || 0,
              level: Number(cloudProfileData.level) || 1,
              streakDays: Number(cloudProfileData.streak_days) || 1,
              lastStudyDate: cloudProfileData.last_study_date || today,
              currentAct: (Number(cloudProfileData.current_act) as ActNumber) || 1,
              placementCompleted: Boolean(cloudProfileData.placement_completed),
              skillBands: (cloudProfileData.skill_bands as SkillBands) || localCurrent.profile.skillBands,
            }
          : undefined;

        const cloudLessons: Record<string, LessonProgressRecord> = {};
        for (const row of lessonsRes.data || []) {
          cloudLessons[row.lesson_id] = {
            lessonId: row.lesson_id,
            skill: row.skill as SkillType,
            score: Number(row.score),
            completedAt: row.completed_at,
          };
        }

        const cloudVocabSRS: Record<string, VocabSRSState> = {};
        for (const row of vocabRes.data || []) {
          cloudVocabSRS[row.word_id] = {
            wordId: row.word_id,
            easeFactor: Number(row.ease_factor),
            intervalDays: Number(row.interval_days),
            repetitions: Number(row.repetitions),
            nextReviewAt: row.next_review_at,
            lastReviewedAt: row.last_reviewed_at || undefined,
          };
        }

        const cloudCustomVocab: VocabItem[] = (customRes.data || []).map((row) => ({
          id: row.word_id,
          lang: row.lang === 'ko' ? 'ko' : 'en',
          lessonNum: typeof row.lesson_num === 'number' ? row.lesson_num : undefined,
          word: row.word,
          ipa: row.ipa || '',
          romanization: row.romanization || undefined,
          pos: row.pos || 'từ vựng',
          meaningVi: row.meaning_vi,
          exampleEn: row.example_en || row.word,
          exampleVi: row.example_vi || row.meaning_vi,
          paraphrases: Array.isArray(row.paraphrases) ? row.paraphrases : [],
          grammarNoteVi: row.grammar_note_vi || undefined,
          act: (Number(row.act) as ActNumber) || 1,
          topic: row.topic || 'Bài trên lớp',
          isCustom: true,
        }));

        const cloudSubs: PracticeSubmission[] = (subsRes.data || []).map((row) => {
          const rawBand =
            row.band_estimate === null || row.band_estimate === undefined
              ? 0
              : Number(row.band_estimate);
          return {
            id: row.id,
            skill: row.skill as 'writing' | 'speaking',
            promptId: row.prompt_id,
            promptTitle: row.prompt_title,
            content: row.content,
            bandEstimate: Number.isFinite(rawBand) ? rawBand : 0,
            aiFeedback: sanitizeAiFeedback(row.ai_feedback),
            createdAt: row.created_at,
          };
        });

        const cloudDaily: DailyProgress | undefined = dailyRes.data
          ? {
              date: dailyRes.data.study_date,
              minutesStudied: Number(dailyRes.data.minutes_studied) || 0,
              vocabReviewed: Number(dailyRes.data.vocab_reviewed) || 0,
              lessonsCompleted: Number(dailyRes.data.lessons_completed) || 0,
              completedQuests: Array.isArray(dailyRes.data.completed_quests)
                ? dailyRes.data.completed_quests
                : [],
            }
          : undefined;

        const cloudSavedIds = Array.isArray(cloudProfileData?.saved_vocab_ids)
          ? (cloudProfileData.saved_vocab_ids as string[])
          : undefined;
        const cloudDeletedCustomIds = Array.isArray(cloudProfileData?.deleted_custom_vocab_ids)
          ? (cloudProfileData.deleted_custom_vocab_ids as string[])
          : undefined;
        const cloudDeletedMediaIds = Array.isArray(cloudProfileData?.deleted_media_ids)
          ? (cloudProfileData.deleted_media_ids as string[])
          : undefined;
        const cloudSettingsUpdatedAt =
          typeof cloudProfileData?.settings_updated_at === 'string'
            ? cloudProfileData.settings_updated_at
            : undefined;

        const cloudMusicTracks: MusicTrack[] = [];
        const cloudGameScenes: GameScene[] = [];
        for (const row of (mediaRes.data || []) as Array<{ kind?: string; payload?: unknown; updated_at?: string }>) {
          if (!row?.payload || typeof row.payload !== 'object') continue;
          if (row.kind === 'music') {
            cloudMusicTracks.push({ ...(row.payload as MusicTrack), isCustom: true });
          } else if (row.kind === 'game') {
            cloudGameScenes.push({ ...(row.payload as GameScene), isCustom: true });
          }
        }

        // Đặt mốc đối chiếu từ đám mây để bước Push sau Merge chỉ đẩy đúng phần chênh lệch (0 ghi thừa nếu đã khớp)
        lastSyncedByUserRef.current = cloudProfile
          ? {
              userId,
              snapshot: {
                profile: {
                  ...cloudProfile,
                  id: userId,
                  email: email || undefined,
                },
                lessonProgress: cloudLessons,
                vocabSRS: cloudVocabSRS,
                savedVocabIds: cloudSavedIds ?? [],
                starterSeeded: Boolean(cloudProfileData?.starter_seeded),
                customVocab: cloudCustomVocab,
                deletedCustomVocabIds: cloudDeletedCustomIds ?? [],
                ...(cloudMusicTracks.length > 0 ? { customMusicTracks: cloudMusicTracks } : {}),
                ...(cloudGameScenes.length > 0 ? { customGameScenes: cloudGameScenes } : {}),
                ...(cloudDeletedMediaIds && cloudDeletedMediaIds.length > 0
                  ? { deletedMediaIds: cloudDeletedMediaIds }
                  : {}),
                submissions: cloudSubs,
                daily: cloudDaily ?? createFreshDaily('1970-01-01'),
                ...(cloudSettingsUpdatedAt ? { settingsUpdatedAt: cloudSettingsUpdatedAt } : {}),
                ...(cloudProfileData?.updated_at ? { updatedAt: cloudProfileData.updated_at } : {}),
              },
            }
          : null;

        const merged = mergePersistedStates(
          localCurrent,
          {
            profile: cloudProfile,
            lessonProgress: cloudLessons,
            vocabSRS: cloudVocabSRS,
            savedVocabIds: cloudSavedIds,
            starterSeeded: Boolean(cloudProfileData?.starter_seeded),
            customVocab: cloudCustomVocab,
            deletedCustomVocabIds: cloudDeletedCustomIds,
            customMusicTracks: cloudMusicTracks,
            customGameScenes: cloudGameScenes,
            deletedMediaIds: cloudDeletedMediaIds,
            submissions: cloudSubs,
            daily: cloudDaily,
            settingsUpdatedAt: cloudSettingsUpdatedAt,
            updatedAt: cloudProfileData?.updated_at || undefined,
          },
          {
            cloudHasProfile: Boolean(cloudProfileData),
            preferCloudSavedVocab: options?.preferCloudSavedVocab,
            today,
          }
        );

        merged.profile = {
          ...merged.profile,
          id: userId,
          email: email || undefined,
        };

        commitState(merged);
        setDueCheckMs(Date.now());

        if (options?.pushAfterMerge !== false) {
          await pushToCloudImmediate(userId, merged);
        } else {
          lastSyncAtRef.current = Date.now();
          setSyncStatus('synced');
          setSyncMessage(
            `Đã đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
          );
        }
      } catch (err) {
        const detail = extractSupabaseErrorMessage(err);
        setSyncStatus('error');
        setSyncMessage(
          detail
            ? `Chưa đồng bộ được: ${detail.slice(0, 140)} (đang dùng bản máy)`
            : 'Chưa đồng bộ được đám mây (đang dùng bản lưu cục bộ)'
        );
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [clearScheduledPush, commitState, pushToCloudImmediate]
  );

  // Lazy-load Supabase SDK và gắn listener đăng nhập sau khi khung giao diện đầu tiên đã hiển thị
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    const initAuth = async () => {
      try {
        const supabase = await getSupabaseClient();
        if (cancelled || !supabase) return;

        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
          const user = session?.user;
          if (user) {
            cloudUserIdRef.current = user.id;
            cloudUserEmailRef.current = user.email || null;
            setCloudUserId(user.id);
            setCloudUserEmail(user.email || null);

            if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || lastAuthUserRef.current !== user.id) {
              lastAuthUserRef.current = user.id;
              void syncBidirectional(user.id, user.email || null, {
                pushAfterMerge: true,
                preferCloudSavedVocab: true,
              });
            }
          } else {
            clearScheduledPush();
            lastSyncedByUserRef.current = null;
            lastAuthUserRef.current = null;
            cloudUserIdRef.current = null;
            cloudUserEmailRef.current = null;
            setCloudUserId(null);
            setCloudUserEmail(null);
            setSyncStatus('local');
            setSyncMessage('Chế độ Khách (Lưu trên thiết bị)');
          }
        });

        unsubscribe = () => {
          listener.subscription.unsubscribe();
        };
      } catch {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncMessage('Không thể khởi tạo kết nối đám mây (đang dùng bản lưu cục bộ)');
        }
      }
    };

    const idleWin = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;
    let timerId: number | null = null;

    if (typeof idleWin.requestIdleCallback === 'function') {
      idleId = idleWin.requestIdleCallback(() => void initAuth(), { timeout: 1200 });
    } else {
      timerId = window.setTimeout(() => void initAuth(), 60);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof idleWin.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      unsubscribe?.();
    };
  }, [clearScheduledPush, syncBidirectional]);

  // Xả ngay hàng đợi đẩy khi ẩn tab / đóng trang; tự chuyển ngày mới & kéo tiến độ khi mở lại PWA
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        void flushPendingPush();
        return;
      }

      setDueCheckMs(Date.now());
      const today = getTodayStr();
      const rolled = rolloverDailyIfNeeded(stateRef.current, today);
      if (rolled !== stateRef.current) {
        commitState(rolled);
      }

      const uid = cloudUserIdRef.current;
      if (uid && Date.now() - lastSyncAtRef.current > 5000) {
        void syncBidirectional(uid, cloudUserEmailRef.current, {
          pushAfterMerge: true,
          preferCloudSavedVocab: true,
        });
      }
    };

    const handlePageHide = () => {
      void flushPendingPush();
    };

    const handleOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const uid = cloudUserIdRef.current;
      if (uid) {
        void syncBidirectional(uid, cloudUserEmailRef.current, {
          pushAfterMerge: true,
          preferCloudSavedVocab: true,
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handleOnline);
    };
  }, [commitState, flushPendingPush, syncBidirectional]);

  const syncNow = useCallback(async () => {
    const uid = cloudUserIdRef.current;
    if (!uid) return;
    await syncBidirectional(uid, cloudUserEmailRef.current, {
      pushAfterMerge: true,
      preferCloudSavedVocab: false,
    });
  }, [syncBidirectional]);

  const setGeminiApiKey = useCallback((key: string) => {
    saveGeminiKey(key);
    setGeminiApiKeyState(key.trim());
  }, []);

  const signInCloud = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      return {
        ok: false,
        message: 'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong file .env.',
      };
    }
    try {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        return { ok: false, message: 'Không thể khởi tạo kết nối Supabase.' };
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, message: error.message };
      return { ok: true, message: 'Đăng nhập thành công! Đang đồng bộ hai chiều...' };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ đăng nhập.',
      };
    }
  }, []);

  const signUpCloud = useCallback(async (email: string, password: string, displayName: string) => {
    if (!isSupabaseConfigured) {
      return { ok: false, message: 'Chưa cấu hình Supabase trong file .env.' };
    }
    try {
      const supabase = await getSupabaseClient();
      if (!supabase) {
        return { ok: false, message: 'Không thể khởi tạo kết nối Supabase.' };
      }
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName || 'Học Giả Mới' } },
      });
      if (error) return { ok: false, message: error.message };
      return {
        ok: true,
        message:
          'Tạo tài khoản thành công! Nếu Supabase bật xác thực email, hãy kiểm tra hộp thư để xác nhận.',
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ đăng ký.',
      };
    }
  }, []);

  const signOutCloud = useCallback(async () => {
    await flushPendingPush();
    clearScheduledPush();
    queuedPushRef.current = null;
    lastSyncedByUserRef.current = null;
    lastAuthUserRef.current = null;
    cloudUserIdRef.current = null;
    cloudUserEmailRef.current = null;
    setCloudUserId(null);
    setCloudUserEmail(null);

    if (isSupabaseConfigured) {
      try {
        const supabase = await getSupabaseClient();
        await supabase?.auth.signOut();
      } catch {
        // Vẫn dọn sạch dữ liệu cục bộ nếu đăng xuất khi mất mạng
      }
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ACTIVE_LANG_STORAGE_KEY);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith('grimoire_draft_')) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }
    commitState(getDefaultState());
    setDueCheckMs(Date.now());
    setActiveStudyLangState('en');
    setSyncStatus('local');
    setSyncMessage('Chế độ Khách (Lưu trên thiết bị)');
  }, [clearScheduledPush, commitState, flushPendingPush]);

  const updateProfileSettings = useCallback(
    (patch: Partial<Pick<UserProfile, 'displayName' | 'dailyMinutes' | 'targetBand' | 'currentAct'>>) => {
      const prev = stateRef.current;
      const nowIso = new Date().toISOString();
      const next: PersistedState = {
        ...prev,
        profile: { ...prev.profile, ...patch },
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const completePlacement = useCallback(
    (band: number, skillBands: SkillBands, recommendedAct: ActNumber) => {
      const today = getTodayStr();
      const prev = rolloverDailyIfNeeded(stateRef.current, today);
      const isFirstPlacement = !prev.profile.placementCompleted;
      const nowIso = new Date().toISOString();
      const nextProfile = applyXpGain(
        {
          ...prev.profile,
          currentBand: roundIeltsBand(band),
          skillBands,
          currentAct: recommendedAct,
          placementCompleted: true,
        },
        isFirstPlacement ? 80 : 0,
        today
      );
      const next: PersistedState = {
        ...prev,
        profile: nextProfile,
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        void pushToCloudImmediate(cloudUserIdRef.current, next);
      }
    },
    [commitState, pushToCloudImmediate]
  );

  const completeLesson = useCallback(
    (
      lessonId: string,
      skill: SkillType,
      score: number,
      xpReward: number,
      studyMinutes = 15,
      options?: { updateBand?: boolean }
    ) => {
      const today = getTodayStr();
      const prev = rolloverDailyIfNeeded(stateRef.current, today);
      const prevRecord = prev.lessonProgress[lessonId];
      const prevBestScore = prevRecord?.score ?? 0;
      const bestScore = Math.max(prevBestScore, score);
      const isFirstCompletion = !prevRecord;
      const shouldUpdateBand = options?.updateBand ?? true;

      const nextSkillBands = { ...prev.profile.skillBands };
      if (shouldUpdateBand && (skill === 'listening' || skill === 'reading')) {
        const lessonAct: ActNumber = LESSON_ACT_BY_ID[lessonId] ?? prev.profile.currentAct;
        nextSkillBands[skill] = computeCappedLessonSkillBand(
          nextSkillBands[skill],
          lessonAct,
          prevBestScore,
          score
        );
      }

      const avgBand = roundIeltsBand(
        (nextSkillBands.listening +
          nextSkillBands.reading +
          nextSkillBands.writing +
          nextSkillBands.speaking) /
          4
      );

      const completedQuestsSet = new Set(prev.daily.completedQuests);
      completedQuestsSet.add('quest_lesson');
      const nextCompletedQuests = Array.from(completedQuestsSet);
      const questBonusXp = computeNewlyCompletedQuestXp(prev.daily.completedQuests, nextCompletedQuests);
      const baseLessonXp = isFirstCompletion ? xpReward : Math.round(xpReward * 0.4);

      const nextProfile = applyXpGain(
        {
          ...prev.profile,
          skillBands: nextSkillBands,
          currentBand: Math.max(prev.profile.currentBand, avgBand),
        },
        baseLessonXp + questBonusXp,
        today
      );

      const next: PersistedState = {
        ...prev,
        profile: nextProfile,
        lessonProgress: {
          ...prev.lessonProgress,
          [lessonId]: {
            lessonId,
            skill,
            score: bestScore,
            completedAt: new Date().toISOString(),
          },
        },
        daily: {
          ...prev.daily,
          minutesStudied: prev.daily.minutesStudied + studyMinutes,
          lessonsCompleted: prev.daily.lessonsCompleted + 1,
          completedQuests: nextCompletedQuests,
        },
        updatedAt: new Date().toISOString(),
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const reviewVocabCard = useCallback(
    (wordId: string, rating: ReviewRating) => {
      const today = getTodayStr();
      const prev = rolloverDailyIfNeeded(stateRef.current, today);
      const current = prev.vocabSRS[wordId] ?? createInitialSRS(wordId);
      const updated = calculateNextSRS(current, rating);

      const nextReviewed = prev.daily.vocabReviewed + 1;
      const completedQuestsSet = new Set(prev.daily.completedQuests);
      if (nextReviewed >= 5) {
        completedQuestsSet.add('quest_vocab');
      }
      const nextCompletedQuests = Array.from(completedQuestsSet);
      const questBonusXp = computeNewlyCompletedQuestXp(prev.daily.completedQuests, nextCompletedQuests);

      const nextSaved = prev.savedVocabIds.includes(wordId)
        ? prev.savedVocabIds
        : [...prev.savedVocabIds, wordId];

      const next: PersistedState = {
        ...prev,
        profile: applyXpGain(prev.profile, (rating === 0 ? 5 : 10) + questBonusXp, today),
        vocabSRS: {
          ...prev.vocabSRS,
          [wordId]: updated,
        },
        savedVocabIds: nextSaved,
        daily: {
          ...prev.daily,
          minutesStudied: prev.daily.minutesStudied + 2,
          vocabReviewed: nextReviewed,
          completedQuests: nextCompletedQuests,
        },
        updatedAt: new Date().toISOString(),
      };
      setDueCheckMs(Date.now());
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const toggleSavedVocab = useCallback(
    (wordId: string) => {
      const prev = stateRef.current;
      const exists = prev.savedVocabIds.includes(wordId);
      const nowIso = new Date().toISOString();
      const next: PersistedState = {
        ...prev,
        savedVocabIds: exists
          ? prev.savedVocabIds.filter((id) => id !== wordId)
          : [...prev.savedVocabIds, wordId],
        starterSeeded: true,
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      setDueCheckMs(Date.now());
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const setBatchSavedVocab = useCallback(
    (wordIds: string[], save: boolean) => {
      const prev = stateRef.current;
      const nextSet = new Set(prev.savedVocabIds);
      for (const id of wordIds) {
        if (save) nextSet.add(id);
        else nextSet.delete(id);
      }
      const nowIso = new Date().toISOString();
      const next: PersistedState = {
        ...prev,
        savedVocabIds: Array.from(nextSet),
        starterSeeded: true,
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      setDueCheckMs(Date.now());
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const addCustomVocab = useCallback(
    (item: Omit<VocabItem, 'id' | 'isCustom'>): VocabItem => {
      const lang: StudyLanguage = item.lang ?? 'en';
      const created: VocabItem = {
        ...item,
        lang,
        id: `${lang}_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        isCustom: true,
      };
      const prev = stateRef.current;
      const nowIso = new Date().toISOString();
      const next: PersistedState = {
        ...prev,
        customVocab: [created, ...prev.customVocab],
        savedVocabIds: [created.id, ...prev.savedVocabIds],
        deletedCustomVocabIds: (prev.deletedCustomVocabIds || []).filter((id) => id !== created.id),
        starterSeeded: true,
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      setDueCheckMs(Date.now());
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
      return created;
    },
    [commitState, schedulePush]
  );

  const deleteCustomVocab = useCallback(
    (wordId: string) => {
      const prev = stateRef.current;
      const nextSRS = { ...prev.vocabSRS };
      delete nextSRS[wordId];
      const nowIso = new Date().toISOString();
      const next: PersistedState = {
        ...prev,
        customVocab: prev.customVocab.filter((v) => v.id !== wordId),
        savedVocabIds: prev.savedVocabIds.filter((id) => id !== wordId),
        deletedCustomVocabIds: Array.from(
          new Set([...(prev.deletedCustomVocabIds || []), wordId])
        ).slice(-200),
        vocabSRS: nextSRS,
        settingsUpdatedAt: nowIso,
        updatedAt: nowIso,
      };
      setDueCheckMs(Date.now());
      commitState(next);

      const uid = cloudUserIdRef.current;
      if (uid && isSupabaseConfigured) {
        clearScheduledPush();
        void (async () => {
          if (pushLoopPromiseRef.current) {
            await pushLoopPromiseRef.current;
          }
          const supabase = await getSupabaseClient();
          if (cloudUserIdRef.current !== uid || !supabase) return;
          const [delCustom, delSrs] = await Promise.all([
            supabase.from('custom_vocab').delete().eq('user_id', uid).eq('word_id', wordId),
            supabase.from('vocab_cards').delete().eq('user_id', uid).eq('word_id', wordId),
          ]);
          if (cloudUserIdRef.current !== uid) return;
          if (delCustom.error || delSrs.error) {
            setSyncStatus('error');
            setSyncMessage('Không thể xóa thẻ trên đám mây (đã xóa trên máy)');
            return;
          }
          await pushToCloudImmediate(uid, stateRef.current);
        })();
      }
    },
    [clearScheduledPush, commitState, pushToCloudImmediate]
  );

  const addPracticeSubmission = useCallback(
    (submission: Omit<PracticeSubmission, 'id' | 'createdAt'>) => {
      const today = getTodayStr();
      const prev = rolloverDailyIfNeeded(stateRef.current, today);
      const record: PracticeSubmission = {
        ...submission,
        id: generateSubmissionId(),
        createdAt: new Date().toISOString(),
      };

      const nextSkillBands = { ...prev.profile.skillBands };
      const hasAiScore = Boolean(submission.aiFeedback) && submission.bandEstimate > 0;
      if (hasAiScore && submission.bandEstimate > nextSkillBands[submission.skill]) {
        nextSkillBands[submission.skill] = roundIeltsBand(submission.bandEstimate);
      }
      const avgBand = roundIeltsBand(
        (nextSkillBands.listening +
          nextSkillBands.reading +
          nextSkillBands.writing +
          nextSkillBands.speaking) /
          4
      );

      const next: PersistedState = {
        ...prev,
        profile: {
          ...prev.profile,
          skillBands: nextSkillBands,
          currentBand: hasAiScore ? Math.max(prev.profile.currentBand, avgBand) : prev.profile.currentBand,
        },
        submissions: [record, ...prev.submissions].slice(0, 30),
        updatedAt: new Date().toISOString(),
      };
      commitState(next);

      const uid = cloudUserIdRef.current;
      if (uid && isSupabaseConfigured) {
        void pushToCloudImmediate(uid, next);
      }
    },
    [commitState, pushToCloudImmediate]
  );

  const upsertCustomMusicTrack = useCallback(
    (track: MusicTrack): MusicTrack => {
      const nowIso = new Date().toISOString();
      const saved: MusicTrack = { ...track, isCustom: true, updatedAt: nowIso };
      const prev = stateRef.current;
      const existing = prev.customMusicTracks || [];
      const nextTracks = [saved, ...existing.filter((t) => t.id !== saved.id)];
      const next: PersistedState = {
        ...prev,
        customMusicTracks: nextTracks,
        deletedMediaIds: (prev.deletedMediaIds || []).filter((id) => id !== saved.id),
        updatedAt: nowIso,
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
      return saved;
    },
    [commitState, schedulePush]
  );

  const deleteCustomMusicTrack = useCallback(
    (trackId: string) => {
      const nowIso = new Date().toISOString();
      const prev = stateRef.current;
      const next: PersistedState = {
        ...prev,
        customMusicTracks: (prev.customMusicTracks || []).filter((t) => t.id !== trackId),
        deletedMediaIds: Array.from(new Set([...(prev.deletedMediaIds || []), trackId])).slice(-200),
        updatedAt: nowIso,
      };
      commitState(next);
      const uid = cloudUserIdRef.current;
      if (uid && isSupabaseConfigured && !legacyMediaTableMissingRef.current) {
        void (async () => {
          const supabase = await getSupabaseClient();
          if (cloudUserIdRef.current !== uid || !supabase) return;
          const delRes = await supabase.from('user_media_items').delete().eq('user_id', uid).eq('media_id', trackId);
          if (delRes.error && isMissingMediaTableError(delRes.error)) {
            legacyMediaTableMissingRef.current = true;
          }
          await pushToCloudImmediate(uid, stateRef.current);
        })();
      }
    },
    [commitState, pushToCloudImmediate]
  );

  const upsertCustomGameScene = useCallback(
    (scene: GameScene): GameScene => {
      const nowIso = new Date().toISOString();
      const saved: GameScene = { ...scene, isCustom: true, updatedAt: nowIso };
      const prev = stateRef.current;
      const existing = prev.customGameScenes || [];
      const nextScenes = [saved, ...existing.filter((s) => s.id !== saved.id)];
      const next: PersistedState = {
        ...prev,
        customGameScenes: nextScenes,
        deletedMediaIds: (prev.deletedMediaIds || []).filter((id) => id !== saved.id),
        updatedAt: nowIso,
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
      return saved;
    },
    [commitState, schedulePush]
  );

  const deleteCustomGameScene = useCallback(
    (sceneId: string) => {
      const nowIso = new Date().toISOString();
      const prev = stateRef.current;
      const next: PersistedState = {
        ...prev,
        customGameScenes: (prev.customGameScenes || []).filter((s) => s.id !== sceneId),
        deletedMediaIds: Array.from(new Set([...(prev.deletedMediaIds || []), sceneId])).slice(-200),
        updatedAt: nowIso,
      };
      commitState(next);
      const uid = cloudUserIdRef.current;
      if (uid && isSupabaseConfigured && !legacyMediaTableMissingRef.current) {
        void (async () => {
          const supabase = await getSupabaseClient();
          if (cloudUserIdRef.current !== uid || !supabase) return;
          const delRes = await supabase.from('user_media_items').delete().eq('user_id', uid).eq('media_id', sceneId);
          if (delRes.error && isMissingMediaTableError(delRes.error)) {
            legacyMediaTableMissingRef.current = true;
          }
          await pushToCloudImmediate(uid, stateRef.current);
        })();
      }
    },
    [commitState, pushToCloudImmediate]
  );

  /**
   * Cộng XP, duy trì chuỗi ngày, thời gian học và Daily Quests cho Thực Chiến Đời Thực (Âm Nhạc / Game AAA)
   * mà KHÔNG làm thay đổi ước lượng Band IELTS (`skillBands`, `currentBand`).
   */
  const awardRealWorldXp = useCallback(
    (xpReward: number, studyMinutes = 10) => {
      const today = getTodayStr();
      const prev = rolloverDailyIfNeeded(stateRef.current, today);
      const completedQuestsSet = new Set(prev.daily.completedQuests);
      completedQuestsSet.add('quest_lesson');
      const nextCompletedQuests = Array.from(completedQuestsSet);
      const questBonusXp = computeNewlyCompletedQuestXp(prev.daily.completedQuests, nextCompletedQuests);

      const nextProfile = applyXpGain(prev.profile, Math.max(0, xpReward) + questBonusXp, today);
      const next: PersistedState = {
        ...prev,
        profile: nextProfile,
        daily: {
          ...prev.daily,
          minutesStudied: prev.daily.minutesStudied + Math.max(1, studyMinutes),
          lessonsCompleted: prev.daily.lessonsCompleted + 1,
          completedQuests: nextCompletedQuests,
        },
        updatedAt: new Date().toISOString(),
      };
      commitState(next);
      if (cloudUserIdRef.current) {
        schedulePush(cloudUserIdRef.current, next);
      }
    },
    [commitState, schedulePush]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(stateRef.current, null, 2);
  }, []);

  const importBackupJson = useCallback(
    (jsonText: string) => {
      try {
        const raw = JSON.parse(jsonText) as unknown;
        const result = sanitizeImportedState(raw, stateRef.current, getDefaultState());
        if (!result.ok) {
          return { ok: false, message: result.message };
        }
        const normalized = rolloverDailyIfNeeded(result.state);
        lastSyncedByUserRef.current = null;
        setDueCheckMs(Date.now());
        commitState(normalized);
        if (cloudUserIdRef.current) {
          void pushToCloudImmediate(cloudUserIdRef.current, normalized);
        }
        return { ok: true, message: 'Khôi phục dữ liệu thành công!' };
      } catch {
        return { ok: false, message: 'Không thể đọc tệp JSON. Vui lòng kiểm tra lại.' };
      }
    },
    [commitState, pushToCloudImmediate]
  );

  const dueVocabCount = dueVocabByLang.en + dueVocabByLang.ko;

  const value = useMemo<AppContextValue>(
    () => ({
      profile: state.profile,
      lessonProgress: state.lessonProgress,
      vocabSRS: state.vocabSRS,
      savedVocabIds: state.savedVocabIds,
      customVocab: state.customVocab,
      customMusicTracks: state.customMusicTracks || [],
      customGameScenes: state.customGameScenes || [],
      submissions: state.submissions,
      daily: state.daily,
      activeStudyLang,
      setActiveStudyLang,
      dueVocabCount,
      dueVocabByLang,
      geminiApiKey,
      setGeminiApiKey,
      cloudConfigured: isSupabaseConfigured,
      cloudUserEmail,
      syncStatus,
      syncMessage,
      signInCloud,
      signUpCloud,
      signOutCloud,
      syncNow,
      updateProfileSettings,
      completePlacement,
      completeLesson,
      reviewVocabCard,
      toggleSavedVocab,
      setBatchSavedVocab,
      addCustomVocab,
      deleteCustomVocab,
      upsertCustomMusicTrack,
      deleteCustomMusicTrack,
      upsertCustomGameScene,
      deleteCustomGameScene,
      awardRealWorldXp,
      addPracticeSubmission,
      exportBackupJson,
      importBackupJson,
    }),
    [
      state,
      activeStudyLang,
      setActiveStudyLang,
      dueVocabCount,
      dueVocabByLang,
      geminiApiKey,
      setGeminiApiKey,
      cloudUserEmail,
      syncStatus,
      syncMessage,
      signInCloud,
      signUpCloud,
      signOutCloud,
      syncNow,
      updateProfileSettings,
      completePlacement,
      completeLesson,
      reviewVocabCard,
      toggleSavedVocab,
      setBatchSavedVocab,
      addCustomVocab,
      deleteCustomVocab,
      upsertCustomMusicTrack,
      deleteCustomMusicTrack,
      upsertCustomGameScene,
      deleteCustomGameScene,
      awardRealWorldXp,
      addPracticeSubmission,
      exportBackupJson,
      importBackupJson,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
