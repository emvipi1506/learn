// d:\App\english\src\lib\__tests__\syncDiff.test.ts
// TypeScript / syncDiff.test.ts / Vitest / Unit Tests for Delta Cloud Sync, Band Ceiling & Listening Matcher

import { describe, expect, it } from 'vitest';
import { computeSyncDelta, hasAnySyncDelta } from '../syncDiff';
import { generateSubmissionId, type PersistedState } from '../syncMerge';
import { computeCappedLessonSkillBand } from '../../data/lessonIndex';
import { LISTENING_LESSONS } from '../../data/lessons';
import { isListeningAnswerCorrect } from '../../pages/ListeningPage';

function makeBaseState(): PersistedState {
  return {
    profile: {
      id: 'user-delta-1',
      displayName: 'Học Giả Delta',
      currentBand: 4.5,
      targetBand: 6.5,
      dailyMinutes: 120,
      xp: 120,
      level: 2,
      streakDays: 4,
      lastStudyDate: '2026-11-26',
      currentAct: 2,
      placementCompleted: true,
      skillBands: {
        listening: 4.5,
        reading: 4.5,
        writing: 4.0,
        speaking: 4.0,
      },
    },
    lessonProgress: {
      lis_act1_routine: {
        lessonId: 'lis_act1_routine',
        skill: 'listening',
        score: 85,
        completedAt: '2026-11-25T10:00:00.000Z',
      },
    },
    vocabSRS: {
      v_habit: {
        wordId: 'v_habit',
        easeFactor: 2.5,
        intervalDays: 6,
        repetitions: 2,
        nextReviewAt: '2026-12-01T10:00:00.000Z',
        lastReviewedAt: '2026-11-25T10:00:00.000Z',
      },
      ko_s1_b06_v01: {
        wordId: 'ko_s1_b06_v01',
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        nextReviewAt: '2026-11-27T10:00:00.000Z',
        lastReviewedAt: '2026-11-26T07:00:00.000Z',
      },
    },
    savedVocabIds: ['v_habit', 'ko_s1_b06_v01'],
    starterSeeded: true,
    customVocab: [
      {
        id: 'en_custom_1',
        lang: 'en',
        word: 'persevere',
        ipa: '/ˌpɜː.sɪˈvɪər/',
        pos: 'v',
        meaningVi: 'bền bỉ',
        exampleEn: 'Persevere through challenges.',
        exampleVi: 'Bền bỉ vượt qua thử thách.',
        paraphrases: [],
        act: 1,
        topic: 'Học tập',
        isCustom: true,
      },
    ],
    deletedCustomVocabIds: [],
    submissions: [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        skill: 'writing',
        promptId: 'wri_act1_routine',
        promptTitle: 'Routine',
        content: 'Existing essay content',
        bandEstimate: 5.5,
        createdAt: '2026-11-25T09:00:00.000Z',
      },
    ],
    daily: {
      date: '2026-11-26',
      minutesStudied: 15,
      vocabReviewed: 3,
      lessonsCompleted: 0,
      completedQuests: ['quest_streak'],
    },
    settingsUpdatedAt: '2026-11-25T08:00:00.000Z',
    updatedAt: '2026-11-26T07:00:00.000Z',
  };
}

describe('Đồng bộ đám mây vi sai (syncDiff.ts)', () => {
  it('trả về delta rỗng (0 ghi mạng) khi snapshot hiện tại khớp hoàn toàn với bản đã đồng bộ', () => {
    const base = makeBaseState();
    const clone: PersistedState = JSON.parse(JSON.stringify(base));
    const delta = computeSyncDelta(base, clone);

    expect(hasAnySyncDelta(delta)).toBe(false);
    expect(delta.profileChanged).toBe(false);
    expect(delta.dailyChanged).toBe(false);
    expect(delta.changedLessons).toHaveLength(0);
    expect(delta.changedVocabSRS).toHaveLength(0);
    expect(delta.changedCustomVocab).toHaveLength(0);
    expect(delta.changedSubmissions).toHaveLength(0);
  });

  it('chỉ đẩy đúng 1 thẻ SRS vừa ôn tập (bỏ qua bài học cũ, customVocab cũ và 30 bài luận cũ)', () => {
    const base = makeBaseState();
    const afterOneFlip: PersistedState = {
      ...base,
      profile: {
        ...base.profile,
        xp: base.profile.xp + 10,
      },
      vocabSRS: {
        ...base.vocabSRS,
        ko_s1_b06_v01: {
          wordId: 'ko_s1_b06_v01',
          easeFactor: 2.6,
          intervalDays: 6,
          repetitions: 2,
          nextReviewAt: '2026-12-02T08:00:00.000Z',
          lastReviewedAt: '2026-11-26T08:00:00.000Z',
        },
      },
      daily: {
        ...base.daily,
        minutesStudied: base.daily.minutesStudied + 2,
        vocabReviewed: base.daily.vocabReviewed + 1,
      },
      updatedAt: '2026-11-26T08:00:00.000Z',
    };

    const delta = computeSyncDelta(base, afterOneFlip);
    expect(hasAnySyncDelta(delta)).toBe(true);
    expect(delta.profileChanged).toBe(true);
    expect(delta.dailyChanged).toBe(true);
    expect(delta.changedVocabSRS).toHaveLength(1);
    expect(delta.changedVocabSRS[0].wordId).toBe('ko_s1_b06_v01');
    expect(delta.changedLessons).toHaveLength(0);
    expect(delta.changedCustomVocab).toHaveLength(0);
    expect(delta.changedSubmissions).toHaveLength(0);
  });

  it('chỉ đẩy profiles khi người dùng bật/tắt lưu thẻ (toggleSavedVocab)', () => {
    const base = makeBaseState();
    const afterToggle: PersistedState = {
      ...base,
      savedVocabIds: [...base.savedVocabIds, 'v_improve'],
      settingsUpdatedAt: '2026-11-26T09:00:00.000Z',
      updatedAt: '2026-11-26T09:00:00.000Z',
    };

    const delta = computeSyncDelta(base, afterToggle);
    expect(delta.profileChanged).toBe(true);
    expect(delta.dailyChanged).toBe(false);
    expect(delta.changedLessons).toHaveLength(0);
    expect(delta.changedVocabSRS).toHaveLength(0);
    expect(delta.changedCustomVocab).toHaveLength(0);
    expect(delta.changedSubmissions).toHaveLength(0);
  });

  it('chỉ lọc bài nộp mới có UUID hợp lệ trong changedSubmissions', () => {
    const base = makeBaseState();
    const newUuid = generateSubmissionId();
    const next: PersistedState = {
      ...base,
      submissions: [
        {
          id: newUuid,
          skill: 'speaking',
          promptId: 'spk_act2_part1',
          promptTitle: 'Part 1',
          content: 'New speaking transcript',
          bandEstimate: 6.0,
          createdAt: '2026-11-26T10:00:00.000Z',
        },
        {
          id: 'sub_legacy_non_uuid',
          skill: 'writing',
          promptId: 'wri_act1_routine',
          promptTitle: 'Legacy',
          content: 'Ignored non-uuid',
          bandEstimate: 5.0,
          createdAt: '2026-11-26T09:50:00.000Z',
        },
        ...base.submissions,
      ],
    };

    const delta = computeSyncDelta(base, next);
    expect(delta.changedSubmissions).toHaveLength(1);
    expect(delta.changedSubmissions[0].id).toBe(newUuid);
  });
});

describe('Trần Band kỹ năng theo Chương bài học (lessonIndex.ts)', () => {
  it('áp trần Chương 1 ở Band 4.0 và giữ nguyên nếu học viên đã ở Band cao hơn (VD: 5.0)', () => {
    // Từ 3.0 đạt 100% bài Chương 1 (+1.0) -> chạm đúng trần 4.0
    expect(computeCappedLessonSkillBand(3.0, 1, 0, 100)).toBe(4.0);
    // Từ 3.5 đạt 100% bài Chương 1 (+1.0 lẽ ra 4.5) -> bị khóa ở trần 4.0
    expect(computeCappedLessonSkillBand(3.5, 1, 0, 100)).toBe(4.0);
    // Đang ở Band 5.0 quay lại ôn bài Chương 1 đạt 100% -> giữ nguyên 5.0 (không hạ, không cộng ảo)
    expect(computeCappedLessonSkillBand(5.0, 1, 0, 100)).toBe(5.0);
  });

  it('tăng đúng theo mốc 70% (+0.5) và 90% (+0.5) trong phạm vi trần các Chương II–IV', () => {
    // Chương 2 (trần 5.0): từ 4.0 đạt 75% -> 4.5; sau đó làm lại đạt 95% -> 5.0
    const after75 = computeCappedLessonSkillBand(4.0, 2, 0, 75);
    expect(after75).toBe(4.5);
    const after95 = computeCappedLessonSkillBand(after75, 2, 75, 95);
    expect(after95).toBe(5.0);

    // Chương 4 (trần 7.0): từ 6.5 đạt 100% -> khóa ở trần 7.0
    expect(computeCappedLessonSkillBand(6.5, 4, 0, 100)).toBe(7.0);
  });
});

describe('So khớp đáp án câu điền từ Listening qua acceptedAnswers (ListeningPage.tsx)', () => {
  it('chấp nhận cả số, chữ tiếng Anh và danh từ đi kèm được khai báo trong acceptedAnswers', () => {
    const q10 = LISTENING_LESSONS[0].questions.find((q) => q.id === 'lq1_2')!;
    expect(isListeningAnswerCorrect(q10, '10')).toBe(true);
    expect(isListeningAnswerCorrect(q10, 'Ten')).toBe(true);
    expect(isListeningAnswerCorrect(q10, '10 new words.')).toBe(true);
    expect(isListeningAnswerCorrect(q10, '12')).toBe(false);

    const q8 = LISTENING_LESSONS[1].questions.find((q) => q.id === 'lq2_2')!;
    expect(isListeningAnswerCorrect(q8, '8')).toBe(true);
    expect(isListeningAnswerCorrect(q8, 'eight books')).toBe(true);
    expect(isListeningAnswerCorrect(q8, 'five')).toBe(false);
  });
});
