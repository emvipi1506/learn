import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  KOREAN_LISTENING_9_TO_13,
  type KoreanListeningQuestion,
} from '../data/koreanListening9to13';
import {
  KOREAN_GRAMMAR_9_TO_13,
  type KoreanGrammarQuestion,
} from '../data/koreanGrammar9to13';

type TestSection = 'listening' | 'grammar';
type TestMode = 'exam' | 'practice';
type LessonFilter = 'all' | 9 | 10 | 11 | 12 | 13;

const LESSON_LABELS: Record<9 | 10 | 11 | 12 | 13, string> = {
  9: 'Bài 9 · 수영을 못해요',
  10: 'Bài 10 · 같이 점심을 먹을까요?',
  11: 'Bài 11 · 매워서 잘 못 먹어요',
  12: 'Bài 12 · 운동화를 보고 싶어요',
  13: 'Bài 13 · K-pop 댄스를 출 수 있어요?',
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function KoreanTestPage() {
  const { completeLesson, lessonProgress } = useApp();

  const [section, setSection] = useState<TestSection>('listening');
  const [mode, setMode] = useState<TestMode>('exam');
  const [lessonFilter, setLessonFilter] = useState<LessonFilter>('all');

  // Trạng thái bài làm
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [expandedTranscripts, setExpandedTranscripts] = useState<Record<string, boolean>>({});
  const [lastXpAwarded, setLastXpAwarded] = useState<number | null>(null);

  // Trạng thái Audio cho phần Nghe
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>({});

  const listeningQuestions = useMemo(() => {
    if (lessonFilter === 'all') return KOREAN_LISTENING_9_TO_13;
    return KOREAN_LISTENING_9_TO_13.filter((q) => q.lesson === lessonFilter);
  }, [lessonFilter]);

  const grammarQuestions = useMemo(() => {
    if (lessonFilter === 'all') return KOREAN_GRAMMAR_9_TO_13;
    return KOREAN_GRAMMAR_9_TO_13.filter((q) => q.lesson === lessonFilter);
  }, [lessonFilter]);

  const activeQuestions: (KoreanListeningQuestion | KoreanGrammarQuestion)[] =
    section === 'listening' ? listeningQuestions : grammarQuestions;

  // Đồng hồ đếm giờ khi ở chế độ Thi thử và chưa nộp bài
  useEffect(() => {
    if (mode !== 'exam' || submitted) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, submitted]);

  // Dừng audio khi đổi tab, đổi chế độ hoặc unmount
  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const resetAttempt = (
    nextSection: TestSection = section,
    nextMode: TestMode = mode,
    nextFilter: LessonFilter = lessonFilter
  ) => {
    stopAudio();
    setSection(nextSection);
    setMode(nextMode);
    setLessonFilter(nextFilter);
    setAnswers({});
    setSubmitted(false);
    setElapsedSec(0);
    setPlayCounts({});
    setAudioProgress({});
    setExpandedTranscripts({});
    setLastXpAwarded(null);
  };

  const handlePlayAudio = (q: KoreanListeningQuestion) => {
    const usedPlays = playCounts[q.id] ?? 0;

    // Nếu đang phát chính câu này -> tạm dừng (trong luyện tập) hoặc không cho dừng giữa chừng ở thi thử
    if (playingId === q.id && audioRef.current) {
      if (mode === 'practice') {
        audioRef.current.pause();
        setPlayingId(null);
      }
      return;
    }

    // Kiểm tra giới hạn 2 lần ở chế độ Thi thử (trước khi nộp bài)
    if (mode === 'exam' && !submitted && usedPlays >= 2) {
      return;
    }

    stopAudio();

    const audio = new Audio(q.audioUrl);
    audioRef.current = audio;
    setPlayingId(q.id);
    setPlayCounts((prev) => ({ ...prev, [q.id]: (prev[q.id] ?? 0) + 1 }));

    audio.ontimeupdate = () => {
      if (!audio.duration || Number.isNaN(audio.duration)) return;
      const pct = Math.min(100, Math.round((audio.currentTime / audio.duration) * 100));
      setAudioProgress((prev) => ({ ...prev, [q.id]: pct }));
    };

    audio.onended = () => {
      setPlayingId(null);
      setAudioProgress((prev) => ({ ...prev, [q.id]: 100 }));
      audioRef.current = null;
    };

    audio.onerror = () => {
      setPlayingId(null);
      audioRef.current = null;
    };

    audio.play().catch(() => {
      setPlayingId(null);
      audioRef.current = null;
    });
  };

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (mode === 'exam' && submitted) return;
    if (mode === 'practice' && answers[questionId] !== undefined) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const answeredCount = activeQuestions.filter((q) => answers[q.id] !== undefined).length;
  const correctCount = activeQuestions.filter((q) => answers[q.id] === q.correctIndex).length;
  const scorePct =
    activeQuestions.length > 0
      ? Math.round((correctCount / activeQuestions.length) * 100)
      : 0;

  // Thống kê theo từng bài 9–13
  const breakdownByLesson = useMemo(() => {
    const lessons: (9 | 10 | 11 | 12 | 13)[] = [9, 10, 11, 12, 13];
    return lessons
      .map((lessonNum) => {
        const qs = activeQuestions.filter((q) => q.lesson === lessonNum);
        const correct = qs.filter((q) => answers[q.id] === q.correctIndex).length;
        return { lesson: lessonNum, total: qs.length, correct };
      })
      .filter((item) => item.total > 0);
  }, [activeQuestions, answers]);

  const handleSubmitExam = () => {
    stopAudio();
    setSubmitted(true);
    const xp = Math.max(20, Math.round(scorePct * 0.8));
    setLastXpAwarded(xp);

    const recordId =
      section === 'listening'
        ? `korean-listening-9-13-${lessonFilter}`
        : `korean-grammar-9-13-${lessonFilter}`;
    const skill = section === 'listening' ? 'listening' : 'reading';
    const studyMin = Math.max(3, Math.round(elapsedSec / 60));

    completeLesson(recordId, skill, scorePct, xp, studyMin, { updateBand: false });
  };

  const savedListeningBest = lessonProgress['korean-listening-9-13-all']?.score;
  const savedGrammarBest = lessonProgress['korean-grammar-9-13-all']?.score;

  return (
    <div className="space-y-6 pb-10">
      {/* === HEADER / TIÊU ĐIỂM === */}
      <header className="sanctuary-panel p-6 sm:p-8 border border-[#C5A059]/25 bg-[#12100E] rounded-[3px] relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#C5A059]">
              Sejong 1 · Tổng Ôn &amp; Kiểm Tra Chuyên Đề
            </p>
            <h1 className="font-crest text-2xl sm:text-3xl font-semibold tracking-[0.06em] text-[#ECE6D8]">
              Kiểm Tra Tiếng Hàn — Bài 9 đến Bài 13
            </h1>
            <p className="text-sm text-[#968D80] leading-relaxed">
              Luyện thi Nghe trực tiếp từ 5 file audio giáo trình Sejong 1 (đã tách theo từng câu hỏi)
              và bộ 30 câu Trắc nghiệm Ngữ pháp trọng tâm Bài 9–13.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <div className="px-4 py-2.5 bg-[#191613] border border-[#C5A059]/20 rounded-[3px]">
              <p className="text-[10px] uppercase tracking-[0.16em] text-[#968D80]">
                Điểm Nghe cao nhất
              </p>
              <p className="text-lg font-semibold text-[#E2C88D] mt-0.5">
                {savedListeningBest !== undefined ? `${savedListeningBest}%` : 'Chưa thi'}
              </p>
            </div>
            <div className="px-4 py-2.5 bg-[#191613] border border-[#C5A059]/20 rounded-[3px]">
              <p className="text-[10px] uppercase tracking-[0.16em] text-[#968D80]">
                Điểm Ngữ pháp cao nhất
              </p>
              <p className="text-lg font-semibold text-[#E2C88D] mt-0.5">
                {savedGrammarBest !== undefined ? `${savedGrammarBest}%` : 'Chưa thi'}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* === THANH ĐIỀU KHIỂN: PHẦN THI / CHẾ ĐỘ / LỌC BÀI === */}
      <section className="bg-[#12100E] border border-[#C5A059]/20 rounded-[3px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          {/* Chọn Phần Nghe / Ngữ pháp */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => resetAttempt('listening', mode, lessonFilter)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-[3px] border transition-colors ${
                section === 'listening'
                  ? 'bg-[#191613] border-[#C5A059] text-[#E2C88D]'
                  : 'bg-transparent border-[#C5A059]/20 text-[#968D80] hover:text-[#ECE6D8]'
              }`}
            >
              <Headphones className="w-4 h-4" />
              Kiểm Tra Nghe ({KOREAN_LISTENING_9_TO_13.length} câu)
            </button>

            <button
              type="button"
              onClick={() => resetAttempt('grammar', mode, lessonFilter)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-[3px] border transition-colors ${
                section === 'grammar'
                  ? 'bg-[#191613] border-[#C5A059] text-[#E2C88D]'
                  : 'bg-transparent border-[#C5A059]/20 text-[#968D80] hover:text-[#ECE6D8]'
              }`}
            >
              <BookOpenCheck className="w-4 h-4" />
              Bài Tập Ngữ Pháp ({KOREAN_GRAMMAR_9_TO_13.length} câu)
            </button>
          </div>

          {/* Chế độ Thi thử vs Luyện tập */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => resetAttempt(section, 'exam', lessonFilter)}
              className={`px-3.5 py-2 text-xs uppercase tracking-[0.14em] rounded-[3px] border transition-colors ${
                mode === 'exam'
                  ? 'bg-[#C5A059]/15 border-[#C5A059] text-[#E2C88D]'
                  : 'border-[#C5A059]/20 text-[#968D80] hover:text-[#ECE6D8]'
              }`}
            >
              Thi Thử
            </button>
            <button
              type="button"
              onClick={() => resetAttempt(section, 'practice', lessonFilter)}
              className={`px-3.5 py-2 text-xs uppercase tracking-[0.14em] rounded-[3px] border transition-colors ${
                mode === 'practice'
                  ? 'bg-[#C5A059]/15 border-[#C5A059] text-[#E2C88D]'
                  : 'border-[#C5A059]/20 text-[#968D80] hover:text-[#ECE6D8]'
              }`}
            >
              Luyện Tập
            </button>

            {mode === 'exam' && (
              <div className="ml-2 inline-flex items-center gap-1.5 px-3 py-2 bg-[#191613] border border-[#C5A059]/20 rounded-[3px] text-xs text-[#E2C88D] font-mono">
                <Clock className="w-3.5 h-3.5 text-[#C5A059]" />
                {formatTime(elapsedSec)}
              </div>
            )}
          </div>
        </div>

        {/* Bộ lọc theo Bài */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#C5A059]/12">
          <span className="text-[11px] uppercase tracking-[0.15em] text-[#968D80] mr-1">
            Phạm vi:
          </span>
          {(['all', 9, 10, 11, 12, 13] as LessonFilter[]).map((item) => (
            <button
              key={String(item)}
              type="button"
              onClick={() => resetAttempt(section, mode, item)}
              className={`px-3 py-1.5 text-xs rounded-[3px] border transition-colors ${
                lessonFilter === item
                  ? 'bg-[#191613] border-[#C5A059] text-[#E2C88D]'
                  : 'border-[#C5A059]/15 text-[#968D80] hover:text-[#ECE6D8]'
              }`}
            >
              {item === 'all' ? 'Tất cả (Bài 9–13)' : `Bài ${item}`}
            </button>
          ))}
        </div>

        {/* Ghi chú quy chế */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#968D80] bg-[#191613] px-3.5 py-2.5 border border-[#C5A059]/15 rounded-[3px]">
          <span>
            {mode === 'exam'
              ? section === 'listening'
                ? 'Chế độ Thi Thử: Mỗi câu chỉ nghe tối đa 2 lần. Nộp bài để xem đáp án, transcript và nhận XP.'
                : 'Chế độ Thi Thử: Hoàn thành các câu trắc nghiệm và bấm Nộp bài để chấm điểm tổng hợp.'
              : 'Chế độ Luyện Tập: Nghe lại không giới hạn, chọn đáp án để xem giải thích và transcript ngay.'}
          </span>
          <span className="shrink-0 text-[#E2C88D]">
            Đã chọn: {answeredCount}/{activeQuestions.length}
          </span>
        </div>
      </section>

      {/* === BẢNG KẾT QUẢ SAU KHI NỘP BÀI (CHẾ ĐỘ THI THỬ) === */}
      {mode === 'exam' && submitted && (
        <section className="sanctuary-panel p-6 bg-[#12100E] border border-[#C5A059]/40 rounded-[3px] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#C5A059]">
                Kết Quả Kiểm Tra
              </p>
              <h2 className="font-crest text-2xl text-[#ECE6D8] mt-1">
                Đạt {correctCount}/{activeQuestions.length} câu ({scorePct}%)
              </h2>
              <p className="text-xs text-[#968D80] mt-1">
                Thời gian làm bài: {formatTime(elapsedSec)}
                {lastXpAwarded !== null ? ` · +${lastXpAwarded} XP đã lưu vào hồ sơ` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => resetAttempt(section, mode, lessonFilter)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#191613] border border-[#C5A059] text-[#E2C88D] text-sm rounded-[3px] hover:bg-[#C5A059]/10"
            >
              <RotateCcw className="w-4 h-4" />
              Làm Lại Đề Này
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-[#C5A059]/15">
            {breakdownByLesson.map((b) => {
              const pct = Math.round((b.correct / b.total) * 100);
              return (
                <div
                  key={b.lesson}
                  className="p-3 bg-[#191613] border border-[#C5A059]/15 rounded-[3px]"
                >
                  <p className="text-[11px] text-[#968D80]">Bài {b.lesson}</p>
                  <p className="text-base font-semibold text-[#ECE6D8] mt-0.5">
                    {b.correct}/{b.total}{' '}
                    <span className="text-xs text-[#C5A059]">({pct}%)</span>
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* === DANH SÁCH CÂU HỎI === */}
      <div className="space-y-4">
        {activeQuestions.map((q, index) => {
          const selected = answers[q.id];
          const isAnswered = selected !== undefined;
          const showFeedback = mode === 'practice' ? isAnswered : submitted;
          const isCorrect = selected === q.correctIndex;

          const isListening = section === 'listening';
          const lq = isListening ? (q as KoreanListeningQuestion) : null;
          const gq = !isListening ? (q as KoreanGrammarQuestion) : null;

          const playsUsed = playCounts[q.id] ?? 0;
          const isPlaying = playingId === q.id;
          const progress = audioProgress[q.id] ?? 0;
          const audioLocked = Boolean(lq && mode === 'exam' && !submitted && playsUsed >= 2 && !isPlaying);

          return (
            <article
              key={q.id}
              className="bg-[#12100E] border border-[#C5A059]/20 rounded-[3px] p-5 sm:p-6 space-y-4"
            >
              {/* Header câu hỏi */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 text-xs font-semibold bg-[#191613] border border-[#C5A059]/30 text-[#E2C88D] rounded-[3px]">
                    Câu {index + 1}
                  </span>
                  <span className="text-xs text-[#968D80]">
                    {LESSON_LABELS[q.lesson]}
                  </span>
                </div>

                {gq && (
                  <span className="text-xs px-2.5 py-1 bg-[#191613] border border-[#C5A059]/20 text-[#C5A059] rounded-[3px]">
                    {gq.grammarPoint}
                  </span>
                )}

                {showFeedback && (
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      isCorrect ? 'text-[#4E8A6E]' : 'text-[#B83B47]'
                    }`}
                  >
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" /> Chính xác
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4" />{' '}
                        {isAnswered ? 'Chưa đúng' : 'Chưa trả lời'}
                      </>
                    )}
                  </span>
                )}
              </div>

              {/* Trình phát Audio cho câu Nghe */}
              {lq && (
                <div className="p-3.5 bg-[#191613] border border-[#C5A059]/20 rounded-[3px] flex flex-col sm:flex-row sm:items-center gap-3">
                  <button
                    type="button"
                    disabled={audioLocked}
                    onClick={() => handlePlayAudio(lq)}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] rounded-[3px] border transition-colors shrink-0 ${
                      audioLocked
                        ? 'border-[#968D80]/25 text-[#968D80]/60 cursor-not-allowed'
                        : isPlaying
                        ? 'bg-[#C5A059]/20 border-[#C5A059] text-[#E2C88D]'
                        : 'bg-[#12100E] border-[#C5A059]/50 text-[#E2C88D] hover:border-[#C5A059]'
                    }`}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        {mode === 'practice' ? 'Tạm dừng' : 'Đang phát...'}
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        {audioLocked ? 'Hết lượt nghe' : 'Nghe đoạn thoại'}
                      </>
                    )}
                  </button>

                  <div className="flex-1 space-y-1.5">
                    <div className="h-1.5 w-full bg-[#090807] border border-[#C5A059]/15 rounded-[2px] overflow-hidden">
                      <div
                        className="h-full bg-[#C5A059] transition-all duration-150"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#968D80]">
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="w-3 h-3 text-[#C5A059]" />
                        File audio Sejong 1 · Bài {lq.lesson}
                      </span>
                      <span>
                        {mode === 'exam' && !submitted
                          ? `Lượt nghe: ${playsUsed}/2`
                          : `Đã nghe: ${playsUsed} lần`}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Nội dung câu hỏi */}
              <div className="space-y-1.5">
                {gq && (
                  <p className="text-xs text-[#968D80]">{gq.promptVi}</p>
                )}
                <p className="text-base sm:text-lg font-medium text-[#ECE6D8] whitespace-pre-line leading-relaxed">
                  {lq ? lq.questionKo : gq?.questionKo}
                </p>
                {lq && (mode === 'practice' || submitted) && (
                  <p className="text-xs text-[#968D80]">{lq.questionVi}</p>
                )}
              </div>

              {/* 4 Lựa chọn */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {q.options.map((opt, optIdx) => {
                  const isSelected = selected === optIdx;
                  const isRightOption = q.correctIndex === optIdx;

                  let styleClass =
                    'bg-[#191613] border-[#C5A059]/20 text-[#ECE6D8] hover:border-[#C5A059]/60';
                  if (showFeedback) {
                    if (isRightOption) {
                      styleClass =
                        'bg-[#4E8A6E]/15 border-[#4E8A6E] text-[#ECE6D8]';
                    } else if (isSelected && !isRightOption) {
                      styleClass =
                        'bg-[#8E2933]/20 border-[#B83B47] text-[#ECE6D8]';
                    } else {
                      styleClass =
                        'bg-[#191613]/60 border-[#C5A059]/10 text-[#968D80]';
                    }
                  } else if (isSelected) {
                    styleClass =
                      'bg-[#C5A059]/15 border-[#C5A059] text-[#E2C88D]';
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => handleSelectOption(q.id, optIdx)}
                      className={`text-left px-4 py-3 text-sm rounded-[3px] border transition-colors flex items-start gap-2.5 ${styleClass}`}
                    >
                      <span className="font-mono text-xs text-[#C5A059] mt-0.5 shrink-0">
                        {String.fromCharCode(65 + optIdx)}.
                      </span>
                      <span className="leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {/* Giải thích & Transcript */}
              {showFeedback && (
                <div className="pt-3 border-t border-[#C5A059]/15 space-y-3">
                  <div className="p-3.5 bg-[#191613] border-l-2 border-[#C5A059] text-xs sm:text-sm text-[#ECE6D8]/90 leading-relaxed">
                    <span className="text-[#E2C88D] font-semibold">Giải thích: </span>
                    {q.explanationVi}
                  </div>

                  {lq && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTranscripts((prev) => ({
                            ...prev,
                            [q.id]: !prev[q.id],
                          }))
                        }
                        className="text-xs text-[#C5A059] hover:text-[#E2C88D] underline underline-offset-4"
                      >
                        {expandedTranscripts[q.id]
                          ? 'Ẩn lời thoại (Transcript)'
                          : 'Xem lời thoại tiếng Hàn & dịch tiếng Việt'}
                      </button>

                      {expandedTranscripts[q.id] && (
                        <div className="mt-2.5 p-3.5 bg-[#090807] border border-[#C5A059]/15 rounded-[3px] space-y-2">
                          {lq.transcript.map((line, i) => (
                            <div key={i} className="text-xs space-y-0.5">
                              <p className="text-[#ECE6D8]">
                                <span className="text-[#C5A059] font-semibold">
                                  {line.speaker}:{' '}
                                </span>
                                {line.text}
                              </p>
                              <p className="text-[#968D80] pl-2">{line.vi}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* === THANH NỘP BÀI (CHẾ ĐỘ THI THỬ) === */}
      {mode === 'exam' && !submitted && activeQuestions.length > 0 && (
        <div className="sticky bottom-4 z-20 flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-[#12100E]/95 backdrop-blur border border-[#C5A059]/40 rounded-[3px]">
          <div className="flex items-center gap-2 text-xs text-[#968D80]">
            {answeredCount < activeQuestions.length ? (
              <>
                <ShieldAlert className="w-4 h-4 text-[#C5A059]" />
                <span>
                  Còn {activeQuestions.length - answeredCount} câu chưa chọn đáp án.
                </span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#4E8A6E]" />
                <span className="text-[#ECE6D8]">
                  Bạn đã trả lời đủ {activeQuestions.length} câu!
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleSubmitExam}
            className="w-full sm:w-auto px-6 py-2.5 bg-[#C5A059] text-[#090807] font-semibold text-sm rounded-[3px] hover:bg-[#E2C88D] transition-colors"
          >
            Nộp Bài &amp; Chấm Điểm
          </button>
        </div>
      )}
    </div>
  );
}
