// d:\App\english\src\data\lessonIndex.ts
// TypeScript / lessonIndex.ts / Browser & Vitest / IELTS 4-Act Lesson Metadata & Band Ceiling

import { roundIeltsBand } from './roadmap';
import type { ActNumber, SkillType } from '../types';

export interface LessonMetaItem {
  id: string;
  skill: SkillType;
  act: ActNumber;
}

export const ACT_BAND_CEILING: Readonly<Record<ActNumber, number>> = {
  1: 4.0,
  2: 5.0,
  3: 6.0,
  4: 7.0,
};

export const LISTENING_LESSON_META: readonly LessonMetaItem[] = [
  { id: 'lis_act1_routine', skill: 'listening', act: 1 },
  { id: 'lis_act2_library', skill: 'listening', act: 2 },
  { id: 'lis_act3_museum', skill: 'listening', act: 3 },
  { id: 'lis_act4_greencity', skill: 'listening', act: 4 },
  { id: 'iec_lis_act1_names', skill: 'listening', act: 1 },
  { id: 'iec_lis_act2_dates', skill: 'listening', act: 2 },
  { id: 'iec_lis_act3_body', skill: 'listening', act: 3 },
  { id: 'iec_lis_act4_inventions', skill: 'listening', act: 4 },
];

export const READING_LESSON_META: readonly LessonMetaItem[] = [
  { id: 'read_act1_habit', skill: 'reading', act: 1 },
  { id: 'read_act2_reading', skill: 'reading', act: 2 },
  { id: 'read_act3_forests', skill: 'reading', act: 3 },
  { id: 'read_act4_paradox', skill: 'reading', act: 4 },
  { id: 'iec_read_act1_health', skill: 'reading', act: 1 },
  { id: 'iec_read_act2_relationships', skill: 'reading', act: 2 },
  { id: 'iec_read_act3_education', skill: 'reading', act: 3 },
  { id: 'iec_read_act4_travel', skill: 'reading', act: 4 },
];

export const WRITING_LESSON_META: readonly LessonMetaItem[] = [
  { id: 'wri_act1_routine', skill: 'writing', act: 1 },
  { id: 'wri_act2_peel', skill: 'writing', act: 2 },
  { id: 'wri_act3_task1', skill: 'writing', act: 3 },
  { id: 'wri_act4_task2', skill: 'writing', act: 4 },
  { id: 'iec_wri_act1_grammar_core', skill: 'writing', act: 1 },
  { id: 'iec_wri_act2_comparison_tenses', skill: 'writing', act: 2 },
  { id: 'iec_wri_act3_quantifiers_relative', skill: 'writing', act: 3 },
  { id: 'iec_wri_act4_academic_style', skill: 'writing', act: 4 },
];

export const SPEAKING_LESSON_META: readonly LessonMetaItem[] = [
  { id: 'spk_act1_intro', skill: 'speaking', act: 1 },
  { id: 'spk_act2_part1', skill: 'speaking', act: 2 },
  { id: 'spk_act3_part2', skill: 'speaking', act: 3 },
  { id: 'spk_act4_part3', skill: 'speaking', act: 4 },
  { id: 'iec_spk_act1_job', skill: 'speaking', act: 1 },
  { id: 'iec_spk_act1_studies', skill: 'speaking', act: 1 },
  { id: 'iec_spk_act2_holiday', skill: 'speaking', act: 2 },
  { id: 'iec_spk_act2_travel', skill: 'speaking', act: 2 },
  { id: 'iec_spk_act3_hobbies', skill: 'speaking', act: 3 },
  { id: 'iec_spk_act3_friends', skill: 'speaking', act: 3 },
];

export const ALL_LESSON_META: readonly LessonMetaItem[] = [
  ...LISTENING_LESSON_META,
  ...READING_LESSON_META,
  ...WRITING_LESSON_META,
  ...SPEAKING_LESSON_META,
];

export const LESSON_ACT_BY_ID: Readonly<Record<string, ActNumber>> = Object.fromEntries(
  ALL_LESSON_META.map((item) => [item.id, item.act])
) as Record<string, ActNumber>;

/**
 * Cập nhật Band kỹ năng cho Listening/Reading có áp trần theo Chương bài học.
 * Nếu học viên đang có Band cao hơn trần của bài dễ, giữ nguyên Band hiện tại (không hạ và không cộng ảo).
 */
export function computeCappedLessonSkillBand(
  currentSkillBand: number,
  lessonAct: ActNumber,
  prevBestScore: number,
  newScore: number
): number {
  if (newScore < 70) return currentSkillBand;

  let bandGain = 0;
  if (prevBestScore < 70 && newScore >= 70) bandGain += 0.5;
  if (prevBestScore < 90 && newScore >= 90) bandGain += 0.5;
  if (bandGain <= 0) return currentSkillBand;

  const ceiling = ACT_BAND_CEILING[lessonAct];
  if (currentSkillBand >= ceiling) return currentSkillBand;

  return Math.min(ceiling, roundIeltsBand(currentSkillBand + bandGain));
}
