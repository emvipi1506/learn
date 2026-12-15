import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Gamepad2,
  Loader2,
  Mic,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { BUILTIN_GAME_SCENES } from '../data/gameScenes';
import { useApp } from '../store/AppContext';
import {
  buildClozeExercise,
  extractYouTubeId,
  fetchYouTubeMetadataAndCaptions,
  formatSeconds,
  isClozeAnswerMatch,
  parseTranscriptToLines,
} from '../lib/mediaParsers';
import { analyzeGameDialogueWithGemini, evaluateShadowingWithGemini } from '../lib/gemini';
import { getSupportedAudioMimeType, isTTSSupported, speakText } from '../lib/speech';
import { YouTubeSyncPlayer, type YouTubeSyncPlayerHandle } from '../components/YouTubeSyncPlayer';
import type { GameScene, MediaVocabEntry, NavTab, ShadowingFeedbackResult } from '../types';

type GameMode = 'cutscene' | 'vocab' | 'practice';
type PracticeSubMode = 'cloze' | 'shadowing';

export function GamesPage({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const {
    customGameScenes,
    upsertCustomGameScene,
    deleteCustomGameScene,
    customVocab,
    addCustomVocab,
    awardRealWorldXp,
    geminiApiKey,
    profile,
  } = useApp();

  const allScenes = useMemo(() => {
    const customIds = new Set(customGameScenes.map((s) => s.id));
    return [...customGameScenes, ...BUILTIN_GAME_SCENES.filter((s) => !customIds.has(s.id))];
  }, [customGameScenes]);

  const [selectedId, setSelectedId] = useState<string>(() => allScenes[0]?.id || '');
  const scene: GameScene =
    allScenes.find((s) => s.id === selectedId) ?? allScenes[0];

  const [mode, setMode] = useState<GameMode>('cutscene');
  const [practiceSub, setPracticeSub] = useState<PracticeSubMode>('shadowing');
  const [currentSec, setCurrentSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopRange, setLoopRange] = useState<{ lineId: string; startSec: number; endSec: number } | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [analyzingSceneId, setAnalyzingSceneId] = useState<string | null>(null);
  const [aiProgressText, setAiProgressText] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add new cutscene form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newGameTitle, setNewGameTitle] = useState('');
  const [newSceneTitle, setNewSceneTitle] = useState('');
  const [newYoutubeUrl, setNewYoutubeUrl] = useState('');
  const [newTranscript, setNewTranscript] = useState('');
  const [ytFetchLoading, setYtFetchLoading] = useState(false);
  const [ytFetchNotice, setYtFetchNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [inlineTranscriptDraft, setInlineTranscriptDraft] = useState('');

  // Cloze state
  const [clozeInputs, setClozeInputs] = useState<Record<string, string>>({});
  const [clozeChecked, setClozeChecked] = useState(false);
  const [clozeRewardedFor, setClozeRewardedFor] = useState<Record<string, boolean>>({});

  // Shadowing state
  const [shadowLineId, setShadowLineId] = useState<string>(() => scene?.lines[0]?.id || '');
  const [isRecording, setIsRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [shadowError, setShadowError] = useState<string | null>(null);
  const [shadowAiLoading, setShadowAiLoading] = useState(false);
  const [shadowFeedback, setShadowFeedback] = useState<ShadowingFeedbackResult | null>(null);

  const playerRef = useRef<YouTubeSyncPlayerHandle | null>(null);
  const selectedIdRef = useRef<string>(scene?.id || selectedId);
  selectedIdRef.current = scene?.id || selectedId;
  const analyzeRunIdRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);

  const clearAudioRecording = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    setAudioBlob(null);
    setShadowFeedback(null);
  }, []);

  const stopRecorderCleanup = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => t.stop());
      activeStreamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopRecorderCleanup();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, [stopRecorderCleanup]);

  const activeLineIndex = useMemo(() => {
    if (!scene?.lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < scene.lines.length; i++) {
      if (currentSec >= scene.lines[i].startSec - 0.35) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [currentSec, scene]);

  const shadowLine = useMemo(
    () => scene?.lines.find((l) => l.id === shadowLineId) ?? scene?.lines[0],
    [scene, shadowLineId]
  );

  const clozeQuestions = useMemo(
    () => buildClozeExercise(scene?.lines || [], 5),
    [scene]
  );

  const savedWordSet = useMemo(() => {
    const s = new Set<string>();
    for (const v of customVocab) {
      s.add(v.word.trim().toLowerCase());
    }
    return s;
  }, [customVocab]);

  const handleSelectScene = (id: string) => {
    const target = allScenes.find((s) => s.id === id);
    selectedIdRef.current = id;
    setSelectedId(id);
    setLoopRange(null);
    setCurrentSec(0);
    setAiError(null);
    setNotice(null);
    setClozeInputs({});
    setClozeChecked(false);
    setShadowLineId(target?.lines[0]?.id || '');
    clearAudioRecording();
  };

  const handlePlaySegment = (lineId: string, startSec: number, endSec?: number) => {
    const safeEnd = endSec && endSec > startSec ? endSec : startSec + 6;
    setLoopRange({ lineId, startSec, endSec: safeEnd });
    playerRef.current?.seekTo(startSec, true);
  };

  const handleToggleLoopLine = (lineId: string, startSec: number, endSec?: number) => {
    if (loopRange?.lineId === lineId) {
      setLoopRange(null);
      return;
    }
    handlePlaySegment(lineId, startSec, endSec);
  };

  const handleSpeakSlow = (text: string) => {
    if (!isTTSSupported()) return;
    speakText(text, { lang: 'en-US', rate: 0.8 });
  };

  const handleSaveVocabEntry = (entry: MediaVocabEntry) => {
    if (savedWordSet.has(entry.word.trim().toLowerCase())) return;
    addCustomVocab({
      lang: 'en',
      word: entry.word,
      ipa: entry.ipa,
      pos: entry.pos,
      meaningVi: entry.meaningVi,
      exampleEn: entry.exampleEn,
      exampleVi: entry.exampleVi,
      paraphrases: [],
      grammarNoteVi: entry.noteVi,
      act: profile.currentAct,
      topic: `Game AAA: ${scene.gameTitle}`,
    });
    setNotice(`Đã lưu "${entry.word}" vào Sổ Từ Vựng SRS.`);
  };

  const handleSaveAllVocab = () => {
    let added = 0;
    const batchSeen = new Set<string>(savedWordSet);
    for (const entry of scene.vocab) {
      const normalized = entry.word.trim().toLowerCase();
      if (!normalized || batchSeen.has(normalized)) continue;
      batchSeen.add(normalized);
      addCustomVocab({
        lang: 'en',
        word: entry.word,
        ipa: entry.ipa,
        pos: entry.pos,
        meaningVi: entry.meaningVi,
        exampleEn: entry.exampleEn,
        exampleVi: entry.exampleVi,
        paraphrases: [],
        grammarNoteVi: entry.noteVi,
        act: profile.currentAct,
        topic: `Game AAA: ${scene.gameTitle}`,
      });
      added += 1;
    }
    setNotice(
      added > 0
        ? `Đã lưu ${added} cụm giao tiếp/từ vựng vào Sổ SRS.`
        : 'Tất cả cụm từ của cảnh này đã có trong Sổ SRS.'
    );
  };

  const runAnalyzeScene = async (targetScene: GameScene) => {
    setAiError(null);
    setNotice(null);
    if (!geminiApiKey.trim()) {
      setAiError('Bạn chưa nhập Gemini API Key. Hãy vào mục Tài Khoản & AI để cấu hình.');
      return;
    }
    if (!targetScene.lines.length) {
      setAiError('Cảnh này chưa có câu thoại để phân tích.');
      return;
    }
    const runId = ++analyzeRunIdRef.current;
    const isViewingTarget = () =>
      analyzeRunIdRef.current === runId && selectedIdRef.current === targetScene.id;

    setAiLoading(true);
    setAnalyzingSceneId(targetScene.id);
    setAiProgressText('Đang kết nối Gemini AI...');
    try {
      const result = await analyzeGameDialogueWithGemini({
        apiKey: geminiApiKey,
        gameTitle: targetScene.gameTitle,
        sceneTitle: targetScene.sceneTitle,
        lines: targetScene.lines,
        forceRetranslate: Boolean(targetScene.aiAnalyzed),
        existingVocab: targetScene.vocab,
        onProgress: ({ completedBatches, totalBatches, lines: partialLines, vocab: partialVocab }) => {
          if (isViewingTarget()) {
            setAiProgressText(`Đang phân vai & dịch phần ${completedBatches}/${totalBatches}...`);
          }
          const partialScene: GameScene = {
            ...targetScene,
            lines: partialLines,
            vocab: partialVocab.length > 0 ? partialVocab : targetScene.vocab,
            aiAnalyzed: completedBatches >= totalBatches,
            isCustom: true,
          };
          upsertCustomGameScene(partialScene);
        },
      });
      const updated: GameScene = {
        ...targetScene,
        lines: result.lines,
        vocab: result.vocab.length > 0 ? result.vocab : targetScene.vocab,
        aiAnalyzed: true,
        isCustom: true,
      };
      upsertCustomGameScene(updated);
      if (isViewingTarget()) {
        setNotice('Gemini AI đã phân vai nhân vật, dịch FULL sắc thái & lưu cache đồng bộ!');
      }
    } catch (err) {
      if (isViewingTarget()) {
        setAiError(err instanceof Error ? err.message : 'Lỗi khi gọi Gemini AI.');
      }
    } finally {
      if (analyzeRunIdRef.current === runId) {
        setAiLoading(false);
        setAnalyzingSceneId(null);
        setAiProgressText(null);
      }
    }
  };

  const handleAnalyzeWithGemini = () => {
    void runAnalyzeScene(scene);
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setNewTranscript(text);
    } catch {
      setFormError('Không thể đọc file phụ đề. Hãy thử dán nội dung trực tiếp.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAutoFetchYouTubeCaptions = async () => {
    setFormError(null);
    setYtFetchNotice(null);
    const ytId = extractYouTubeId(newYoutubeUrl);
    if (!ytId) {
      setFormError('Vui lòng dán link YouTube hoặc Video ID hợp lệ (11 ký tự) trước.');
      return;
    }

    setYtFetchLoading(true);
    try {
      const meta = await fetchYouTubeMetadataAndCaptions(newYoutubeUrl);
      if (meta.title && !newSceneTitle.trim()) {
        setNewSceneTitle(meta.title);
      }
      if (meta.hasCaptions && meta.transcriptText) {
        setNewTranscript(meta.transcriptText);
        setYtFetchNotice('Đã kéo phụ đề YouTube thành công! Bạn có thể bấm "Lưu Cutscene" rồi dùng AI phân vai nhân vật.');
      } else {
        setYtFetchNotice(
          meta.message ||
            'Video này không có phụ đề (CC) công khai hoặc bị YouTube chặn kéo tự động. Bạn vẫn có thể bấm "Lưu Cutscene" để xem video trước hoặc dán transcript / tải file .srt.'
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lấy phụ đề từ YouTube.');
    } finally {
      setYtFetchLoading(false);
    }
  };

  const handleCreateScene = () => {
    setFormError(null);
    const ytId = extractYouTubeId(newYoutubeUrl);
    if (!ytId) {
      setFormError('Vui lòng dán link YouTube hoặc Video ID hợp lệ (11 ký tự).');
      return;
    }
    const parsedLines = newTranscript.trim() ? parseTranscriptToLines(newTranscript) : [];

    const created: GameScene = {
      id: `game_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      gameTitle: newGameTitle.trim() || 'Game AAA',
      sceneTitle: newSceneTitle.trim() || 'Cutscene tự thêm',
      youtubeId: ytId,
      genreTag: 'Tự thêm',
      xpReward: 45,
      lines: parsedLines,
      vocab: [],
      aiAnalyzed: false,
      isCustom: true,
    };
    const saved = upsertCustomGameScene(created);
    selectedIdRef.current = saved.id;
    setSelectedId(saved.id);
    setShadowLineId(saved.lines[0]?.id || '');
    setShowAddForm(false);
    setNewGameTitle('');
    setNewSceneTitle('');
    setNewYoutubeUrl('');
    setNewTranscript('');
    setYtFetchNotice(null);
    if (parsedLines.length > 0 && geminiApiKey.trim()) {
      void runAnalyzeScene(saved);
    } else {
      setNotice(
        parsedLines.length > 0
          ? 'Đã thêm Cutscene mới! Hãy nhập Gemini API Key ở mục Tài Khoản & AI rồi bấm "Phân Vai & Giải Mã AI".'
          : 'Đã lưu Cutscene từ YouTube! Bạn có thể xem video ngay và bổ sung transcript ở khung bên phải.'
      );
    }
  };

  const handleSaveInlineTranscript = () => {
    const parsedLines = parseTranscriptToLines(inlineTranscriptDraft);
    if (parsedLines.length === 0) return;
    const updated: GameScene = {
      ...scene,
      lines: parsedLines,
      aiAnalyzed: false,
      isCustom: true,
    };
    const saved = upsertCustomGameScene(updated);
    selectedIdRef.current = saved.id;
    setSelectedId(saved.id);
    setShadowLineId(saved.lines[0]?.id || '');
    setInlineTranscriptDraft('');
    if (geminiApiKey.trim()) {
      void runAnalyzeScene(saved);
    } else {
      setNotice('Đã cập nhật transcript! Bấm "Phân Vai & Giải Mã AI" để tự động nhận diện nhân vật & dịch nghĩa.');
    }
  };

  const handleCheckCloze = () => {
    setClozeChecked(true);
    const correctCount = clozeQuestions.filter((q) =>
      isClozeAnswerMatch(clozeInputs[q.id] || '', q.answer)
    ).length;

    if (correctCount > 0 && !clozeRewardedFor[scene.id]) {
      const earned = Math.max(20, Math.round((correctCount / Math.max(1, clozeQuestions.length)) * scene.xpReward));
      awardRealWorldXp(earned, 10);
      setClozeRewardedFor((prev) => ({ ...prev, [scene.id]: true }));
      setNotice(`Hoàn thành Dialogue Cloze (${correctCount}/${clozeQuestions.length}) · +${earned} XP (giữ nguyên Band IELTS).`);
    }
  };

  const handleStartShadowRecording = async () => {
    setShadowError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setShadowError('Trình duyệt hiện tại chưa hỗ trợ thu âm micro.');
      return;
    }
    clearAudioRecording();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      activeStreamRef.current = stream;
      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobType });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          setAudioUrl(url);
          setAudioBlob(blob);
        }
        if (activeStreamRef.current) {
          activeStreamRef.current.getTracks().forEach((t) => t.stop());
          activeStreamRef.current = null;
        }
        setIsRecording(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setShadowError('Không thể truy cập Micro. Hãy cấp quyền Micro cho trình duyệt rồi thử lại.');
      setIsRecording(false);
    }
  };

  const handleStopShadowRecording = () => {
    stopRecorderCleanup();
  };

  const handleEvaluateShadowing = async () => {
    if (!shadowLine) return;
    setShadowError(null);
    if (!geminiApiKey.trim()) {
      setShadowError('Bạn chưa nhập Gemini API Key trong mục Tài Khoản & AI.');
      return;
    }
    if (!audioBlob) {
      setShadowError('Hãy thu âm giọng đọc của bạn trước khi nhờ AI chấm.');
      return;
    }
    setShadowAiLoading(true);
    try {
      const res = await evaluateShadowingWithGemini({
        apiKey: geminiApiKey,
        speaker: shadowLine.speaker,
        targetLineEn: shadowLine.en,
        audioBlob,
      });
      setShadowFeedback(res);
      awardRealWorldXp(25, 5);
      setNotice('Đã chấm Shadowing +25 XP (giữ nguyên Band IELTS).');
    } catch (err) {
      setShadowError(err instanceof Error ? err.message : 'Lỗi khi chấm phát âm bằng Gemini AI.');
    } finally {
      setShadowAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* === HEADER === */}
      <header className="ornate-panel p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-crest uppercase tracking-[0.22em] text-[#C5A059]">
            <Gamepad2 className="w-4 h-4" />
            <span>Thực Chiến Đời Thực · Chương Game AAA</span>
          </div>
          <h1 className="font-fantasy text-2xl sm:text-3xl text-[#ECE6D8] mt-1.5">
            Hội Thoại Qua Cutscene Game AAA
          </h1>
          <p className="text-xs sm:text-sm text-[#968D80] mt-1">
            Mổ xẻ hội thoại theo nhân vật · Tiếng lóng &amp; Sắc thái · Đọc nhại Shadowing đối chiếu giọng thật
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="btn-brass px-4 py-2.5 text-xs uppercase tracking-[0.14em] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showAddForm ? 'Đóng Form' : 'Thêm Cutscene'}</span>
        </button>
      </header>

      {/* === FORM THÊM CUTSCENE MỚI === */}
      {showAddForm && (
        <section className="sanctuary-panel p-5 sm:p-6 space-y-4 border-[#C5A059]/35">
          <h2 className="font-crest text-sm uppercase tracking-[0.16em] text-[#E2C88D] border-b border-[#C5A059]/15 pb-3">
            Thêm Cutscene Mới (YouTube Transcript / .SRT / .VTT)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#968D80] mb-1">Tên Game</label>
              <input
                value={newGameTitle}
                onChange={(e) => setNewGameTitle(e.target.value)}
                placeholder="VD: The Last of Us Part I"
                className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#968D80] mb-1">Tên phân cảnh</label>
              <input
                value={newSceneTitle}
                onChange={(e) => setNewSceneTitle(e.target.value)}
                placeholder="VD: Joel & Ellie Ranch Scene"
                className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#968D80] mb-1">Link YouTube hoặc Video ID</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={newYoutubeUrl}
                onChange={(e) => setNewYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
              <button
                type="button"
                onClick={handleAutoFetchYouTubeCaptions}
                disabled={ytFetchLoading}
                className="px-3.5 py-2 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#C5A059]/20 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {ytFetchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Tự kéo phụ đề YouTube</span>
              </button>
            </div>
          </div>

          {ytFetchNotice && (
            <p className="text-xs text-[#E2C88D] bg-[#C5A059]/10 border border-[#C5A059]/30 px-3 py-2 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C5A059]" />
              <span>{ytFetchNotice}</span>
            </p>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-[11px] text-[#968D80]">
                Dán Transcript YouTube (VD: 0:12 ...) hoặc tải .SRT / .VTT — có thể bỏ trống để lưu xem video trước
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#C5A059]/35 bg-[#C5A059]/10 text-[11px] text-[#E2C88D] cursor-pointer hover:bg-[#C5A059]/20">
                <Upload className="w-3.5 h-3.5" />
                <span>Tải .srt / .vtt</span>
                <input
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={handleSubtitleUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={5}
              value={newTranscript}
              onChange={(e) => setNewTranscript(e.target.value)}
              placeholder="0:12&#10;Arthur: I guess I'm afraid.&#10;0:16&#10;Sister: There is nothing to be afraid of."
              className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-xs text-[#ECE6D8] font-mono focus:outline-none focus:border-[#E2C88D]"
            />
          </div>

          {formError && <p className="text-xs text-[#F2B5BC]">{formError}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 border border-[#C5A059]/25 text-xs text-[#968D80] hover:text-[#ECE6D8] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleCreateScene}
              className="btn-brass px-5 py-2 text-xs uppercase tracking-wider cursor-pointer"
            >
              Lưu Cutscene
            </button>
          </div>
        </section>
      )}

      {/* === DANH SÁCH CUTSCENE === */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {allScenes.map((s) => {
          const active = s.id === scene.id;
          return (
            <div
              key={s.id}
              className={`shrink-0 flex items-center gap-2 border px-3.5 py-2.5 transition ${
                active
                  ? 'border-[#E2C88D] bg-[#C5A059]/15 text-[#F4E6C5]'
                  : 'border-[#C5A059]/20 bg-[#12100E] text-[#B8B0A2] hover:border-[#C5A059]/45'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSelectScene(s.id)}
                className="text-left cursor-pointer"
              >
                <p className="text-[10px] uppercase tracking-wider text-[#C5A059] font-crest">
                  {s.gameTitle}
                </p>
                <p className="text-xs font-semibold leading-tight mt-0.5">{s.sceneTitle}</p>
              </button>
              {s.isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    deleteCustomGameScene(s.id);
                    if (selectedId === s.id) {
                      const next = BUILTIN_GAME_SCENES[0];
                      if (next) handleSelectScene(next.id);
                    }
                  }}
                  title="Xóa cutscene tự thêm"
                  className="p-1 text-[#968D80] hover:text-[#F2B5BC] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {notice && (
        <div className="sanctuary-panel px-4 py-3 border-[#4E8A6E]/50 bg-[#4E8A6E]/10 text-xs text-[#9CE0BD] flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-[#9CE0BD] cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {aiError && (
        <div className="sanctuary-panel px-4 py-3 border-[#8E2933]/60 bg-[#8E2933]/15 text-xs text-[#F2B5BC] flex items-center justify-between gap-2">
          <span>{aiError}</span>
          {!geminiApiKey.trim() && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="underline text-[#E2C88D] shrink-0 cursor-pointer"
            >
              Mở Cài đặt AI
            </button>
          )}
        </div>
      )}

      {/* === BỐ CỤC 2 CỘT === */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột Trái: YouTube Clip */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
          <div className="sanctuary-panel p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-crest uppercase tracking-[0.2em] text-[#C5A059]">
                  {scene.gameTitle}
                </p>
                <h2 className="font-fantasy text-lg text-[#ECE6D8] mt-0.5">{scene.sceneTitle}</h2>
              </div>
              <span className="text-[11px] font-crest px-2 py-0.5 border border-[#C5A059]/30 text-[#C5A059] shrink-0">
                +{scene.xpReward} XP
              </span>
            </div>

            <YouTubeSyncPlayer
              ref={playerRef}
              youtubeId={scene.youtubeId}
              loopRange={loopRange ? { startSec: loopRange.startSec, endSec: loopRange.endSec } : null}
              onClearLoop={() => setLoopRange(null)}
              onTimeUpdate={setCurrentSec}
              playbackRate={playbackRate}
              onRateChange={setPlaybackRate}
            />

            <div className="pt-2 border-t border-[#C5A059]/15 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#968D80]">
                {aiLoading && analyzingSceneId === scene.id && aiProgressText
                  ? aiProgressText
                  : scene.aiAnalyzed
                  ? 'Đã phân vai & giải mã (Cache)'
                  : 'Chưa phân tích AI'}
              </span>
              <button
                type="button"
                onClick={handleAnalyzeWithGemini}
                disabled={aiLoading && analyzingSceneId === scene.id}
                className="px-3 py-1.5 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#C5A059]/20 cursor-pointer disabled:opacity-50"
              >
                {aiLoading && analyzingSceneId === scene.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {aiLoading && analyzingSceneId === scene.id
                    ? aiProgressText || 'Đang phân tích...'
                    : scene.aiAnalyzed
                    ? 'Phân Tích Lại AI'
                    : 'Phân Vai & Giải Mã AI'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Cột Phải: 3 Chế Độ */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-3 border border-[#C5A059]/25 bg-[#0E0C0A]">
            {[
              { id: 'cutscene' as GameMode, label: '1. Mổ Xẻ Thoại' },
              { id: 'vocab' as GameMode, label: `2. Cụm Từ (${scene.vocab.length})` },
              { id: 'practice' as GameMode, label: '3. Cloze & Shadowing' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`py-2.5 px-2 text-xs font-semibold transition cursor-pointer ${
                  mode === tab.id
                    ? 'bg-[#C5A059]/18 text-[#E2C88D] border-b-2 border-[#E2C88D]'
                    : 'text-[#968D80] hover:text-[#ECE6D8]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* CHẾ ĐỘ 1: MỔ XẺ HỘI THOẠI THEO NHÂN VẬT */}
          {mode === 'cutscene' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-2.5 max-h-[65vh] overflow-y-auto">
              {scene.lines.length === 0 && (
                <div className="p-4 border border-[#C5A059]/25 bg-[#12100E] space-y-3">
                  <p className="text-xs text-[#C5A059] font-semibold">
                    Cutscene này chưa có lời thoại. Bạn có thể dán transcript YouTube hoặc tải file .SRT / .VTT:
                  </p>
                  <textarea
                    rows={5}
                    value={inlineTranscriptDraft}
                    onChange={(e) => setInlineTranscriptDraft(e.target.value)}
                    placeholder="0:12&#10;Arthur: I guess I'm afraid."
                    className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-xs text-[#ECE6D8] font-mono focus:outline-none focus:border-[#E2C88D]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveInlineTranscript}
                      disabled={!inlineTranscriptDraft.trim()}
                      className="btn-brass px-4 py-1.5 text-xs uppercase tracking-wider cursor-pointer disabled:opacity-40"
                    >
                      Lưu Transcript
                    </button>
                  </div>
                </div>
              )}
              {scene.lines.map((line, idx) => {
                const isActive = idx === activeLineIndex;
                const isLooping = loopRange?.lineId === line.id;
                return (
                  <div
                    key={line.id}
                    className={`p-3.5 border transition ${
                      isActive
                        ? 'border-[#E2C88D]/70 bg-[#C5A059]/12'
                        : 'border-[#C5A059]/15 bg-[#12100E] hover:border-[#C5A059]/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => playerRef.current?.seekTo(line.startSec, true)}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[11px] font-crest uppercase tracking-wider text-[#E2C88D]">
                            {line.speaker}
                          </span>
                          <span className="text-[10px] font-mono text-[#968D80]">
                            {formatSeconds(line.startSec)}
                          </span>
                        </div>
                        <p className={`text-sm leading-relaxed ${isActive ? 'text-[#F4E6C5] font-semibold' : 'text-[#ECE6D8]'}`}>
                          {line.en}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleLoopLine(line.id, line.startSec, line.endSec)}
                          title="Lặp 1 câu (A-B)"
                          className={`p-1.5 border cursor-pointer transition ${
                            isLooping
                              ? 'border-[#8E2933] bg-[#8E2933]/30 text-[#F2B5BC]'
                              : 'border-[#C5A059]/20 text-[#968D80] hover:text-[#E2C88D]'
                          }`}
                        >
                          <Repeat className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeakSlow(line.en)}
                          title="Nghe đọc chậm (TTS)"
                          className="p-1.5 border border-[#C5A059]/20 text-[#968D80] hover:text-[#E2C88D] cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {line.vi && (
                      <p className="text-xs text-[#B8B0A2] mt-1.5 leading-relaxed">{line.vi}</p>
                    )}
                    {line.slangNoteVi && (
                      <p className="text-[11px] text-[#E2C88D] bg-[#191613] border-l-2 border-[#C5A059] px-2.5 py-1.5 mt-2">
                        {line.slangNoteVi}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* CHẾ ĐỘ 2: CỤM GIAO TIẾP & TỪ VỰNG */}
          {mode === 'vocab' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#C5A059]/15">
                <p className="text-xs text-[#968D80]">
                  Lưu cụm giao tiếp, thành ngữ &amp; tiếng lóng vào Sổ Từ Vựng SRS bằng 1 chạm.
                </p>
                {scene.vocab.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveAllVocab}
                    className="px-3 py-1.5 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold cursor-pointer hover:bg-[#C5A059]/20 shrink-0"
                  >
                    Lưu tất cả
                  </button>
                )}
              </div>

              {scene.vocab.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-xs text-[#968D80]">
                    Chưa có cụm từ rút trích. Bấm &ldquo;Phân Vai &amp; Giải Mã AI&rdquo; ở cột bên trái để Gemini rút trích cụm giao tiếp hay nhất.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {scene.vocab.map((item) => {
                    const isSaved = savedWordSet.has(item.word.trim().toLowerCase());
                    return (
                      <div
                        key={item.id}
                        className="p-3.5 border border-[#C5A059]/20 bg-[#12100E] flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#E2C88D]">{item.word}</span>
                            {item.ipa && <span className="text-xs text-[#968D80] font-mono">{item.ipa}</span>}
                            <span className="text-[10px] px-1.5 py-0.5 border border-[#C5A059]/30 text-[#C5A059]">
                              {item.pos}
                            </span>
                          </div>
                          <p className="text-xs text-[#ECE6D8]">{item.meaningVi}</p>
                          <p className="text-[11px] text-[#968D80] italic">
                            &ldquo;{item.exampleEn}&rdquo; — {item.exampleVi}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSpeakSlow(item.word)}
                            className="p-2 border border-[#C5A059]/20 text-[#968D80] hover:text-[#E2C88D] cursor-pointer"
                            title="Nghe phát âm"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveVocabEntry(item)}
                            disabled={isSaved}
                            className={`px-3 py-1.5 border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              isSaved
                                ? 'border-[#4E8A6E]/50 bg-[#4E8A6E]/15 text-[#7CC49E] cursor-default'
                                : 'border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] hover:bg-[#C5A059]/20'
                            }`}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : <BookMarked className="w-3.5 h-3.5" />}
                            <span>{isSaved ? 'Đã lưu SRS' : 'Lưu SRS'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CHẾ ĐỘ 3: DIALOGUE CLOZE & SHADOWING */}
          {mode === 'practice' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-4">
              <div className="flex gap-2 border-b border-[#C5A059]/15 pb-3">
                <button
                  type="button"
                  onClick={() => setPracticeSub('shadowing')}
                  className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                    practiceSub === 'shadowing'
                      ? 'border-[#E2C88D] bg-[#C5A059]/18 text-[#E2C88D]'
                      : 'border-[#C5A059]/20 text-[#968D80]'
                  }`}
                >
                  Đọc Nhại (Shadowing)
                </button>
                <button
                  type="button"
                  onClick={() => setPracticeSub('cloze')}
                  className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                    practiceSub === 'cloze'
                      ? 'border-[#E2C88D] bg-[#C5A059]/18 text-[#E2C88D]'
                      : 'border-[#C5A059]/20 text-[#968D80]'
                  }`}
                >
                  Nghe Điền Từ (Dialogue Cloze)
                </button>
              </div>

              {practiceSub === 'shadowing' && shadowLine && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] text-[#968D80] mb-1.5">
                      Chọn câu thoại để đọc nhại theo nhân vật:
                    </label>
                    <select
                      value={shadowLine.id}
                      onChange={(e) => {
                        setShadowLineId(e.target.value);
                        clearAudioRecording();
                      }}
                      className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-xs text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
                    >
                      {scene.lines.map((l) => (
                        <option key={l.id} value={l.id}>
                          [{l.speaker} · {formatSeconds(l.startSec)}] {l.en}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-4 border border-[#C5A059]/25 bg-[#12100E] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-crest text-xs uppercase tracking-wider text-[#E2C88D]">
                        {shadowLine.speaker}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleLoopLine(shadowLine.id, shadowLine.startSec, shadowLine.endSec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#C5A059]/35 text-[11px] text-[#E2C88D] hover:bg-[#C5A059]/12 cursor-pointer"
                        >
                          <Repeat className="w-3 h-3" />
                          Lặp clip gốc
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSpeakSlow(shadowLine.en)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#C5A059]/25 text-[11px] text-[#968D80] hover:text-[#ECE6D8] cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                          Đọc chậm
                        </button>
                      </div>
                    </div>
                    <p className="text-base text-[#F4E6C5] font-medium leading-relaxed">
                      &ldquo;{shadowLine.en}&rdquo;
                    </p>
                    {shadowLine.vi && <p className="text-xs text-[#968D80]">{shadowLine.vi}</p>}
                  </div>

                  {/* Thu âm & Nghe đối chiếu */}
                  <div className="p-4 border border-[#C5A059]/20 bg-[#0E0C0A] space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {!isRecording ? (
                        <button
                          type="button"
                          onClick={handleStartShadowRecording}
                          className="px-4 py-2 bg-[#8E2933] border border-[#E2C88D]/50 text-[#F6EFE2] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[#a3313c]"
                        >
                          <Mic className="w-4 h-4" />
                          <span>Thu Âm Giọng Bạn</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleStopShadowRecording}
                          className="px-4 py-2 bg-[#8E2933] border border-[#E2C88D] text-[#F6EFE2] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer animate-pulse"
                        >
                          <Square className="w-4 h-4" />
                          <span>Dừng Thu Âm</span>
                        </button>
                      )}

                      {audioUrl && (
                        <button
                          type="button"
                          onClick={handleEvaluateShadowing}
                          disabled={shadowAiLoading}
                          className="btn-brass px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {shadowAiLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>Nhờ Gemini AI Chấm Phát Âm</span>
                        </button>
                      )}
                    </div>

                    {audioUrl && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] text-[#C5A059]">
                          Bản thu của bạn (nghe lại để đối chiếu trực tiếp với clip gốc):
                        </p>
                        <audio controls src={audioUrl} className="w-full h-9" />
                      </div>
                    )}

                    {shadowError && (
                      <p className="text-xs text-[#F2B5BC] flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        {shadowError}
                      </p>
                    )}

                    {shadowFeedback && (
                      <div className="p-3.5 border border-[#4E8A6E]/45 bg-[#4E8A6E]/10 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-crest text-[#E2C88D] uppercase tracking-wider">
                            Độ rõ &amp; Ngữ điệu AI chấm
                          </span>
                          <span className="font-crest text-base text-[#7CC49E] font-bold">
                            {shadowFeedback.clarityScore}/100
                          </span>
                        </div>
                        <p className="text-[#968D80]">
                          AI nghe được: <span className="text-[#ECE6D8] italic">&ldquo;{shadowFeedback.transcriptEn}&rdquo;</span>
                        </p>
                        <p className="text-[#ECE6D8]">
                          <strong className="text-[#C5A059]">Phát âm:</strong> {shadowFeedback.pronunciationVi}
                        </p>
                        <p className="text-[#ECE6D8]">
                          <strong className="text-[#C5A059]">Ngữ điệu:</strong> {shadowFeedback.intonationVi}
                        </p>
                        <p className="text-[#E2C88D]">
                          <strong>Mẹo:</strong> {shadowFeedback.tipVi}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {practiceSub === 'cloze' && (
                <div className="space-y-3.5">
                  {clozeQuestions.length === 0 ? (
                    <p className="text-xs text-[#968D80] py-6 text-center">
                      Phân cảnh này chưa đủ câu dài để tạo bài tập điền từ.
                    </p>
                  ) : (
                    <>
                      {clozeQuestions.map((q, idx) => {
                        const userVal = clozeInputs[q.id] || '';
                        const isCorrect = clozeChecked && isClozeAnswerMatch(userVal, q.answer);
                        const isWrong = clozeChecked && !isCorrect;
                        return (
                          <div key={q.id} className="p-3.5 border border-[#C5A059]/20 bg-[#12100E] space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-crest text-[#C5A059]">
                                Câu {idx + 1} {q.speaker ? `· ${q.speaker}` : ''} · {formatSeconds(q.startSec)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handlePlaySegment(q.lineId, q.startSec, q.endSec)}
                                className="inline-flex items-center gap-1 px-2 py-1 border border-[#C5A059]/30 text-[11px] text-[#E2C88D] hover:bg-[#C5A059]/12 cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                Nghe đoạn này
                              </button>
                            </div>

                            <div className="text-sm text-[#ECE6D8] leading-relaxed flex flex-wrap items-center gap-1.5">
                              <span>{q.beforeBlank}</span>
                              <input
                                value={userVal}
                                onChange={(e) =>
                                  setClozeInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="điền từ..."
                                className={`w-28 px-2 py-1 text-xs bg-[#191613] border focus:outline-none ${
                                  isCorrect
                                    ? 'border-[#4E8A6E] text-[#7CC49E]'
                                    : isWrong
                                    ? 'border-[#8E2933] text-[#F2B5BC]'
                                    : 'border-[#C5A059]/40 text-[#E2C88D]'
                                }`}
                              />
                              <span>{q.afterBlank}</span>
                            </div>

                            {clozeChecked && isWrong && (
                              <p className="text-[11px] text-[#E2C88D]">
                                Đáp án đúng: <strong>{q.answer}</strong>
                              </p>
                            )}
                            {q.vi && <p className="text-[11px] text-[#968D80]">{q.vi}</p>}
                          </div>
                        );
                      })}

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setClozeInputs({});
                            setClozeChecked(false);
                          }}
                          className="px-3.5 py-2 border border-[#C5A059]/25 text-xs text-[#968D80] hover:text-[#ECE6D8] cursor-pointer"
                        >
                          Làm lại
                        </button>
                        <button
                          type="button"
                          onClick={handleCheckCloze}
                          className="btn-brass px-5 py-2 text-xs uppercase tracking-wider cursor-pointer"
                        >
                          Kiểm Tra &amp; Nhận XP
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
