// d:\App\english\src\data\vocabIndex.ts
// TypeScript / vocabIndex.ts / Browser & Vitest / Compact Built-in Vocabulary Index (EN + Sejong 1 KO)

import { isCardDue } from '../lib/srs';
import type { ActNumber, StudyLanguage, VocabItem, VocabSRSState } from '../types';

export interface VocabIndexEntry {
  id: string;
  lang: StudyLanguage;
  act: ActNumber;
}

const EN_RAW: readonly [string, ActNumber][] = [
  ['v_habit', 1],
  ['v_improve', 1],
  ['v_schedule', 1],
  ['v_challenge', 1],
  ['v_consistent', 1],
  ['v_commute', 1],
  ['v_budget', 1],
  ['v_foundation', 1],
  ['v_beneficial', 2],
  ['v_significant', 2],
  ['v_maintain', 2],
  ['v_essential', 2],
  ['v_distraction', 2],
  ['v_accessible', 2],
  ['v_approach', 2],
  ['v_skimming', 2],
  ['v_alleviate', 3],
  ['v_sustainable', 3],
  ['v_implement', 3],
  ['v_phenomenon', 3],
  ['v_prioritize', 3],
  ['v_mitigate', 3],
  ['v_fluctuate', 3],
  ['v_ornamental', 3],
  ['v_ubiquitous', 4],
  ['v_exacerbate', 4],
  ['v_unprecedented', 4],
  ['v_paramount', 4],
  ['v_paradox', 4],
  ['v_disparity', 4],
  ['v_catalyst', 4],
  ['v_constraints', 4],
  ['v_paralysis', 4],
];

// 90 thẻ Tiếng Anh IE CROWN (30 thẻ Ngữ pháp + 60 thẻ Từ vựng từ 17 Slides & 4 Sách PDF)
const IE_CROWN_RAW: readonly [string, ActNumber][] = [
  ['iec_g_01', 1], ['iec_g_02', 1], ['iec_g_03', 1], ['iec_g_04', 1], ['iec_g_05', 1],
  ['iec_g_06', 1], ['iec_g_07', 2], ['iec_g_08', 2], ['iec_g_09', 2], ['iec_g_10', 2],
  ['iec_g_11', 1], ['iec_g_12', 2], ['iec_g_13', 2], ['iec_g_14', 2], ['iec_g_15', 2],
  ['iec_g_16', 2], ['iec_g_17', 3], ['iec_g_18', 3], ['iec_g_19', 3], ['iec_g_20', 3],
  ['iec_g_21', 3], ['iec_g_22', 3], ['iec_g_23', 4], ['iec_g_24', 4], ['iec_g_25', 3],
  ['iec_g_26', 2], ['iec_g_27', 4], ['iec_g_28', 2], ['iec_g_29', 3], ['iec_g_30', 1],
  ['iec_v_01', 1], ['iec_v_02', 1], ['iec_v_03', 1], ['iec_v_04', 2], ['iec_v_05', 2],
  ['iec_v_06', 1], ['iec_v_07', 2], ['iec_v_08', 2], ['iec_v_09', 2], ['iec_v_10', 2],
  ['iec_v_11', 1], ['iec_v_12', 2], ['iec_v_13', 1], ['iec_v_14', 1], ['iec_v_15', 2],
  ['iec_v_16', 2], ['iec_v_17', 2], ['iec_v_18', 3], ['iec_v_19', 3], ['iec_v_20', 3],
  ['iec_v_21', 2], ['iec_v_22', 2], ['iec_v_23', 2], ['iec_v_24', 3], ['iec_v_25', 2],
  ['iec_v_26', 2], ['iec_v_27', 2], ['iec_v_28', 3], ['iec_v_29', 3], ['iec_v_30', 1],
  ['iec_v_31', 2], ['iec_v_32', 1], ['iec_v_33', 1], ['iec_v_34', 1], ['iec_v_35', 2],
  ['iec_v_36', 3], ['iec_v_37', 2], ['iec_v_38', 3], ['iec_v_39', 2], ['iec_v_40', 3],
  ['iec_v_41', 1], ['iec_v_42', 2], ['iec_v_43', 1], ['iec_v_44', 1], ['iec_v_45', 3],
  ['iec_v_46', 3], ['iec_v_47', 3], ['iec_v_48', 2], ['iec_v_49', 3], ['iec_v_50', 3],
  ['iec_v_51', 1], ['iec_v_52', 3], ['iec_v_53', 2], ['iec_v_54', 3], ['iec_v_55', 2],
  ['iec_v_56', 2], ['iec_v_57', 4], ['iec_v_58', 4], ['iec_v_59', 3], ['iec_v_60', 4],
];

// Mã hóa gọn 317 thẻ Tiếng Hàn Sejong 1 (Bài 06–20): [số_bài, act, số_ngữ_pháp, số_từ_vựng]
const KO_LESSON_COUNTS: readonly [number, ActNumber, number, number][] = [
  [6, 1, 2, 19],
  [7, 1, 2, 15],
  [8, 1, 2, 30],
  [9, 1, 2, 16],
  [10, 1, 3, 32],
  [11, 2, 2, 21],
  [12, 2, 2, 24],
  [13, 2, 2, 16],
  [14, 2, 2, 14],
  [15, 2, 2, 19],
  [16, 3, 2, 20],
  [17, 3, 2, 13],
  [18, 3, 2, 19],
  [19, 3, 2, 18],
  [20, 3, 2, 10],
];

function expandKoreanIndex(): VocabIndexEntry[] {
  const entries: VocabIndexEntry[] = [];
  for (const [lesson, act, gCount, vCount] of KO_LESSON_COUNTS) {
    const lessonPad = String(lesson).padStart(2, '0');
    for (let g = 1; g <= gCount; g++) {
      entries.push({ id: `ko_s1_b${lessonPad}_g${g}`, lang: 'ko', act });
    }
    for (let v = 1; v <= vCount; v++) {
      const vPad = String(v).padStart(2, '0');
      entries.push({ id: `ko_s1_b${lessonPad}_v${vPad}`, lang: 'ko', act });
    }
  }
  return entries;
}

const KO_INDEX: readonly VocabIndexEntry[] = expandKoreanIndex();

export const BUILTIN_VOCAB_INDEX: readonly VocabIndexEntry[] = [
  ...EN_RAW.map(([id, act]) => ({ id, lang: 'en' as const, act })),
  ...IE_CROWN_RAW.map(([id, act]) => ({ id, lang: 'en' as const, act })),
  ...KO_INDEX,
];

export const STARTER_EN_ACT1_IDS: readonly string[] = [...EN_RAW, ...IE_CROWN_RAW]
  .filter(([, act]) => act === 1)
  .map(([id]) => id);

export const STARTER_KO_IDS: readonly string[] = KO_INDEX.slice(0, 10).map((item) => item.id);

export function countDueVocabByLang(
  savedVocabIds: readonly string[],
  vocabSRS: Readonly<Record<string, VocabSRSState>>,
  customVocab: readonly Pick<VocabItem, 'id' | 'lang'>[],
  nowMs: number = Date.now()
): { en: number; ko: number } {
  if (savedVocabIds.length === 0) return { en: 0, ko: 0 };
  const savedSet = new Set(savedVocabIds);
  const seen = new Set<string>();
  let en = 0;
  let ko = 0;

  for (const item of customVocab) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (!savedSet.has(item.id)) continue;
    if (!isCardDue(vocabSRS[item.id], nowMs)) continue;
    if ((item.lang ?? 'en') === 'ko') ko += 1;
    else en += 1;
  }

  for (const item of BUILTIN_VOCAB_INDEX) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (!savedSet.has(item.id)) continue;
    if (!isCardDue(vocabSRS[item.id], nowMs)) continue;
    if (item.lang === 'ko') ko += 1;
    else en += 1;
  }

  return { en, ko };
}
