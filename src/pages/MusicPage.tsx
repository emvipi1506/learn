import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  Disc3,
  Loader2,
  Music,
  Play,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { BUILTIN_MUSIC_TRACKS } from '../data/musicSamples';
import { useApp } from '../store/AppContext';
import {
  buildClozeExercise,
  extractYouTubeId,
  fetchLyricsFromLrclib,
  fetchYouTubeMetadataAndCaptions,
  formatSeconds,
  isClozeAnswerMatch,
  parseLrcLyrics,
  splitYouTubeSongTitle,
  type LrclibSearchResult,
} from '../lib/mediaParsers';
import { analyzeMusicLyricsWithGemini } from '../lib/gemini';
import { isTTSSupported, speakText } from '../lib/speech';
import { YouTubeSyncPlayer, type YouTubeSyncPlayerHandle } from '../components/YouTubeSyncPlayer';
import type { MediaVocabEntry, MusicTrack, NavTab } from '../types';

type MusicMode = 'karaoke' | 'vocab' | 'cloze';

export function MusicPage({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const {
    customMusicTracks,
    upsertCustomMusicTrack,
    deleteCustomMusicTrack,
    customVocab,
    addCustomVocab,
    awardRealWorldXp,
    geminiApiKey,
    profile,
  } = useApp();

  const allTracks = useMemo(() => {
    const customIds = new Set(customMusicTracks.map((t) => t.id));
    return [...customMusicTracks, ...BUILTIN_MUSIC_TRACKS.filter((t) => !customIds.has(t.id))];
  }, [customMusicTracks]);

  const [selectedId, setSelectedId] = useState<string>(() => allTracks[0]?.id || '');
  const track: MusicTrack =
    allTracks.find((t) => t.id === selectedId) ?? allTracks[0];

  const [mode, setMode] = useState<MusicMode>('karaoke');
  const [currentSec, setCurrentSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopRange, setLoopRange] = useState<{ lineId: string; startSec: number; endSec: number } | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [analyzingTrackId, setAnalyzingTrackId] = useState<string | null>(null);
  const [aiProgressText, setAiProgressText] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add new song modal/drawer state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newYoutubeUrl, setNewYoutubeUrl] = useState('');
  const [newRawLyrics, setNewRawLyrics] = useState('');
  const [lrclibLoading, setLrclibLoading] = useState(false);
  const [ytFetchLoading, setYtFetchLoading] = useState(false);
  const [lrclibError, setLrclibError] = useState<string | null>(null);
  const [lrclibResults, setLrclibResults] = useState<LrclibSearchResult[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [inlineLyricsDraft, setInlineLyricsDraft] = useState('');

  // Cloze state
  const [clozeInputs, setClozeInputs] = useState<Record<string, string>>({});
  const [clozeChecked, setClozeChecked] = useState(false);
  const [clozeRewardedFor, setClozeRewardedFor] = useState<Record<string, boolean>>({});

  const playerRef = useRef<YouTubeSyncPlayerHandle | null>(null);
  const selectedIdRef = useRef<string>(track?.id || selectedId);
  selectedIdRef.current = track?.id || selectedId;
  const analyzeRunIdRef = useRef<number>(0);

  const activeLineIndex = useMemo(() => {
    if (!track?.lines.length) return -1;
    let idx = -1;
    for (let i = 0; i < track.lines.length; i++) {
      if (currentSec >= track.lines[i].startSec - 0.35) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [currentSec, track]);

  const clozeQuestions = useMemo(
    () => buildClozeExercise(track?.lines || [], 5),
    [track]
  );

  const savedWordSet = useMemo(() => {
    const s = new Set<string>();
    for (const v of customVocab) {
      s.add(v.word.trim().toLowerCase());
    }
    return s;
  }, [customVocab]);

  const handleSelectTrack = (id: string) => {
    selectedIdRef.current = id;
    setSelectedId(id);
    setLoopRange(null);
    setCurrentSec(0);
    setAiError(null);
    setNotice(null);
    setClozeInputs({});
    setClozeChecked(false);
  };

  const handleLineClick = (startSec: number) => {
    playerRef.current?.seekTo(startSec, true);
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
    speakText(text, { lang: 'en-US', rate: 0.78 });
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
      topic: `Âm Nhạc: ${track.title}`,
    });
    setNotice(`Đã lưu "${entry.word}" vào Sổ Từ Vựng SRS.`);
  };

  const handleSaveAllVocab = () => {
    let added = 0;
    const batchSeen = new Set<string>(savedWordSet);
    for (const entry of track.vocab) {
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
        topic: `Âm Nhạc: ${track.title}`,
      });
      added += 1;
    }
    setNotice(
      added > 0
        ? `Đã lưu ${added} từ vựng/idiom mới vào Sổ SRS.`
        : 'Tất cả từ vựng của bài hát này đã có trong Sổ SRS.'
    );
  };

  const runAnalyzeTrack = async (targetTrack: MusicTrack) => {
    setAiError(null);
    setNotice(null);
    if (!geminiApiKey.trim()) {
      setAiError('Bạn chưa nhập Gemini API Key. Hãy vào mục Tài Khoản & AI để cấu hình.');
      return;
    }
    if (!targetTrack.lines.length) {
      setAiError('Bài hát chưa có lời để phân tích.');
      return;
    }
    const runId = ++analyzeRunIdRef.current;
    const isViewingTarget = () =>
      analyzeRunIdRef.current === runId && selectedIdRef.current === targetTrack.id;

    setAiLoading(true);
    setAnalyzingTrackId(targetTrack.id);
    setAiProgressText('Đang kết nối Gemini AI...');
    try {
      const result = await analyzeMusicLyricsWithGemini({
        apiKey: geminiApiKey,
        title: targetTrack.title,
        artist: targetTrack.artist,
        lines: targetTrack.lines,
        forceRetranslate: Boolean(targetTrack.aiAnalyzed),
        existingVocab: targetTrack.vocab,
        onProgress: ({ completedBatches, totalBatches, lines: partialLines, vocab: partialVocab }) => {
          if (isViewingTarget()) {
            setAiProgressText(`Đang dịch phần ${completedBatches}/${totalBatches}...`);
          }
          const partialTrack: MusicTrack = {
            ...targetTrack,
            lines: partialLines,
            vocab: partialVocab.length > 0 ? partialVocab : targetTrack.vocab,
            aiAnalyzed: completedBatches >= totalBatches,
            isCustom: true,
          };
          upsertCustomMusicTrack(partialTrack);
        },
      });
      const updatedTrack: MusicTrack = {
        ...targetTrack,
        lines: result.lines,
        vocab: result.vocab.length > 0 ? result.vocab : targetTrack.vocab,
        aiAnalyzed: true,
        isCustom: true,
      };
      upsertCustomMusicTrack(updatedTrack);
      if (isViewingTarget()) {
        setNotice('Đã phân tích FULL lời bài hát, slang & từ vựng và lưu cache đồng bộ!');
      }
    } catch (err) {
      if (isViewingTarget()) {
        setAiError(err instanceof Error ? err.message : 'Lỗi khi gọi Gemini AI.');
      }
    } finally {
      if (analyzeRunIdRef.current === runId) {
        setAiLoading(false);
        setAnalyzingTrackId(null);
        setAiProgressText(null);
      }
    }
  };

  const handleAnalyzeWithGemini = () => {
    void runAnalyzeTrack(track);
  };

  const handleSearchLrclib = async () => {
    setLrclibError(null);
    setLrclibResults([]);
    setLrclibLoading(true);
    try {
      const results = await fetchLyricsFromLrclib(newTitle, newArtist);
      if (results.length === 0) {
        setLrclibError('Không tìm thấy lời trên LRCLIB. Bạn có thể dán lời trực tiếp vào ô bên dưới.');
      } else {
        setLrclibResults(results.slice(0, 6));
      }
    } catch (err) {
      setLrclibError(err instanceof Error ? err.message : 'Lỗi kết nối LRCLIB.');
    } finally {
      setLrclibLoading(false);
    }
  };

  const handlePickLrclibResult = (item: LrclibSearchResult) => {
    if (!newTitle.trim()) setNewTitle(item.trackName);
    if (!newArtist.trim()) setNewArtist(item.artistName);
    setNewRawLyrics(item.syncedLyrics || item.plainLyrics || '');
    setLrclibResults([]);
  };

  const handleAutoFetchFromYouTube = async () => {
    setFormError(null);
    setLrclibError(null);
    setLrclibResults([]);
    const ytId = extractYouTubeId(newYoutubeUrl);
    if (!ytId) {
      setFormError('Vui lòng dán link YouTube hoặc Video ID hợp lệ (11 ký tự) trước.');
      return;
    }

    setYtFetchLoading(true);
    try {
      const meta = await fetchYouTubeMetadataAndCaptions(newYoutubeUrl);
      let guessedTitle = newTitle.trim();
      let guessedArtist = newArtist.trim();

      if (meta.title) {
        const split = splitYouTubeSongTitle(meta.title, meta.authorName);
        if (!guessedTitle) {
          guessedTitle = split.title;
          setNewTitle(split.title);
        }
        if (!guessedArtist && split.artist) {
          guessedArtist = split.artist;
          setNewArtist(split.artist);
        }
      }

      // Thử tìm lời có mốc thời gian trên LRCLIB dựa theo tên bài vừa lấy
      if (guessedTitle) {
        try {
          const results = await fetchLyricsFromLrclib(guessedTitle, guessedArtist);
          if (results.length > 0) {
            const best = results.find((r) => r.syncedLyrics) || results[0];
            if (!newRawLyrics.trim()) {
              setNewRawLyrics(best.syncedLyrics || best.plainLyrics || '');
            }
            if (results.length > 1) {
              setLrclibResults(results.slice(0, 6));
            }
            return;
          }
        } catch {
          // Bỏ qua lỗi LRCLIB để fallback sang phụ đề YouTube (nếu có)
        }
      }

      if (meta.hasCaptions && meta.lrcText && !newRawLyrics.trim()) {
        setNewRawLyrics(meta.lrcText);
      } else if (!newRawLyrics.trim()) {
        setLrclibError(
          meta.message ||
            'Chưa tìm thấy lời trên LRCLIB. Bạn vẫn có thể bấm "Lưu Bài Hát" để xem video trước hoặc dán lời thủ công.'
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lấy thông tin từ YouTube.');
    } finally {
      setYtFetchLoading(false);
    }
  };

  const handleCreateTrack = () => {
    setFormError(null);
    const ytId = extractYouTubeId(newYoutubeUrl);
    if (!ytId) {
      setFormError('Vui lòng dán link YouTube hoặc Video ID hợp lệ (11 ký tự).');
      return;
    }
    const parsedLines = newRawLyrics.trim() ? parseLrcLyrics(newRawLyrics) : [];
    const created: MusicTrack = {
      id: `music_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: newTitle.trim() || 'Bài hát mới',
      artist: newArtist.trim() || 'YouTube',
      youtubeId: ytId,
      levelTag: 'Tự thêm',
      xpReward: 40,
      lines: parsedLines,
      vocab: [],
      aiAnalyzed: false,
      isCustom: true,
    };
    const saved = upsertCustomMusicTrack(created);
    selectedIdRef.current = saved.id;
    setSelectedId(saved.id);
    setShowAddForm(false);
    setNewTitle('');
    setNewArtist('');
    setNewYoutubeUrl('');
    setNewRawLyrics('');
    setLrclibResults([]);
    if (parsedLines.length > 0 && geminiApiKey.trim()) {
      void runAnalyzeTrack(saved);
    } else {
      setNotice(
        parsedLines.length > 0
          ? 'Đã thêm bài hát mới! Hãy nhập Gemini API Key ở mục Tài Khoản & AI rồi bấm "Phân Tích AI (1 lần)".'
          : 'Đã lưu bài hát từ YouTube! Bạn có thể nghe nhạc ngay hoặc dán thêm lời ở khung bên phải.'
      );
    }
  };

  const handleSaveInlineLyrics = () => {
    const parsedLines = parseLrcLyrics(inlineLyricsDraft);
    if (parsedLines.length === 0) return;
    const updated: MusicTrack = {
      ...track,
      lines: parsedLines,
      aiAnalyzed: false,
      isCustom: true,
    };
    const saved = upsertCustomMusicTrack(updated);
    selectedIdRef.current = saved.id;
    setSelectedId(saved.id);
    setInlineLyricsDraft('');
    if (geminiApiKey.trim()) {
      void runAnalyzeTrack(saved);
    } else {
      setNotice('Đã cập nhật lời bài hát! Bạn có thể bấm "Phân Tích AI (1 lần)" để dịch & rút từ vựng.');
    }
  };

  const handleCheckCloze = () => {
    setClozeChecked(true);
    const correctCount = clozeQuestions.filter((q) =>
      isClozeAnswerMatch(clozeInputs[q.id] || '', q.answer)
    ).length;

    if (correctCount > 0 && !clozeRewardedFor[track.id]) {
      const earned = Math.max(15, Math.round((correctCount / Math.max(1, clozeQuestions.length)) * track.xpReward));
      awardRealWorldXp(earned, 8);
      setClozeRewardedFor((prev) => ({ ...prev, [track.id]: true }));
      setNotice(`Hoàn thành Lyric Cloze (${correctCount}/${clozeQuestions.length}) · +${earned} XP (giữ nguyên Band IELTS).`);
    }
  };

  return (
    <div className="space-y-6">
      {/* === HEADER === */}
      <header className="ornate-panel p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-crest uppercase tracking-[0.22em] text-[#C5A059]">
            <Disc3 className="w-4 h-4" />
            <span>Thực Chiến Đời Thực · Chương Âm Nhạc</span>
          </div>
          <h1 className="font-fantasy text-2xl sm:text-3xl text-[#ECE6D8] mt-1.5">
            Học Tiếng Anh Qua Âm Nhạc
          </h1>
          <p className="text-xs sm:text-sm text-[#968D80] mt-1">
            Đồng bộ YouTube từng câu · Giải mã Slang &amp; Idiom · Lưu thẳng vào Sổ Từ Vựng SRS
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="btn-brass px-4 py-2.5 text-xs uppercase tracking-[0.14em] inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showAddForm ? 'Đóng Form' : 'Thêm Bài Hát'}</span>
        </button>
      </header>

      {/* === FORM THÊM BÀI HÁT MỚI (LRCLIB + FALLBACK DÁN LỜI) === */}
      {showAddForm && (
        <section className="sanctuary-panel p-5 sm:p-6 space-y-4 border-[#C5A059]/35">
          <div className="flex items-center justify-between border-b border-[#C5A059]/15 pb-3">
            <h2 className="font-crest text-sm uppercase tracking-[0.16em] text-[#E2C88D]">
              Thêm Bài Hát &amp; Kéo Lời Tự Động (LRCLIB)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-[#968D80] mb-1">Tên bài hát</label>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="VD: Shape of You"
                className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#968D80] mb-1">Ca sĩ (tùy chọn)</label>
              <input
                value={newArtist}
                onChange={(e) => setNewArtist(e.target.value)}
                placeholder="VD: Ed Sheeran"
                className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handleSearchLrclib}
                disabled={lrclibLoading}
                className="w-full px-3 py-2 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:bg-[#C5A059]/20 cursor-pointer disabled:opacity-50"
              >
                {lrclibLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>Tìm lời LRCLIB</span>
              </button>
            </div>
          </div>

          {lrclibError && (
            <p className="text-xs text-[#F2B5BC] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {lrclibError}
            </p>
          )}

          {lrclibResults.length > 0 && (
            <div className="space-y-1.5 bg-[#0E0C0A] border border-[#C5A059]/20 p-3">
              <p className="text-[11px] text-[#C5A059] uppercase tracking-wider font-semibold mb-2">
                Chọn bản lời khớp nhất:
              </p>
              {lrclibResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickLrclibResult(item)}
                  className="w-full text-left px-3 py-2 border border-[#C5A059]/15 bg-[#151310] hover:border-[#E2C88D] flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <span className="text-[#ECE6D8] truncate">
                    <strong>{item.trackName}</strong> — {item.artistName}
                  </span>
                  <span
                    className={`shrink-0 px-2 py-0.5 text-[10px] border ${
                      item.syncedLyrics
                        ? 'border-[#4E8A6E]/50 text-[#7CC49E] bg-[#4E8A6E]/15'
                        : 'border-[#C5A059]/30 text-[#968D80]'
                    }`}
                  >
                    {item.syncedLyrics ? 'Có mốc thời gian (LRC)' : 'Văn bản thường'}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="block text-[11px] text-[#968D80] mb-1">
              Link YouTube hoặc Video ID (11 ký tự)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={newYoutubeUrl}
                onChange={(e) => setNewYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-sm text-[#ECE6D8] focus:outline-none focus:border-[#E2C88D]"
              />
              <button
                type="button"
                onClick={handleAutoFetchFromYouTube}
                disabled={ytFetchLoading}
                className="px-3.5 py-2 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#C5A059]/20 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {ytFetchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Tự lấy tên &amp; lời</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#968D80] mb-1">
              Lời bài hát — tùy chọn (hỗ trợ LRC [00:12.34] hoặc dán lời thường; có thể để trống để lưu video trước)
            </label>
            <textarea
              rows={5}
              value={newRawLyrics}
              onChange={(e) => setNewRawLyrics(e.target.value)}
              placeholder="[00:12.00] I heard that you're settled down&#10;[00:19.50] That you found a girl..."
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
              onClick={handleCreateTrack}
              className="btn-brass px-5 py-2 text-xs uppercase tracking-wider cursor-pointer"
            >
              Lưu Bài Hát
            </button>
          </div>
        </section>
      )}

      {/* === DANH SÁCH BÀI HÁT === */}
      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {allTracks.map((t) => {
          const active = t.id === track.id;
          return (
            <div
              key={t.id}
              className={`shrink-0 flex items-center gap-2 border px-3.5 py-2.5 transition ${
                active
                  ? 'border-[#E2C88D] bg-[#C5A059]/15 text-[#F4E6C5]'
                  : 'border-[#C5A059]/20 bg-[#12100E] text-[#B8B0A2] hover:border-[#C5A059]/45'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSelectTrack(t.id)}
                className="text-left cursor-pointer"
              >
                <p className="text-xs font-semibold leading-tight">{t.title}</p>
                <p className="text-[10px] text-[#968D80] mt-0.5">
                  {t.artist} {t.levelTag ? `· ${t.levelTag}` : ''}
                </p>
              </button>
              {t.isCustom && (
                <button
                  type="button"
                  onClick={() => {
                    deleteCustomMusicTrack(t.id);
                    if (selectedId === t.id) {
                      const next = BUILTIN_MUSIC_TRACKS[0];
                      if (next) handleSelectTrack(next.id);
                    }
                  }}
                  title="Xóa bài hát tự thêm"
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

      {/* === BỐ CỤC 2 CỘT BIÊN TẬP === */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột Trái: Trình phát YouTube & Nút Phân Tích AI */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-6">
          <div className="sanctuary-panel p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-fantasy text-lg text-[#E2C88D]">{track.title}</h2>
                <p className="text-xs text-[#968D80]">{track.artist}</p>
              </div>
              <span className="text-[11px] font-crest px-2 py-0.5 border border-[#C5A059]/30 text-[#C5A059]">
                +{track.xpReward} XP
              </span>
            </div>

            <YouTubeSyncPlayer
              ref={playerRef}
              youtubeId={track.youtubeId}
              loopRange={loopRange ? { startSec: loopRange.startSec, endSec: loopRange.endSec } : null}
              onClearLoop={() => setLoopRange(null)}
              onTimeUpdate={setCurrentSec}
              playbackRate={playbackRate}
              onRateChange={setPlaybackRate}
            />

            <div className="pt-2 border-t border-[#C5A059]/15 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#968D80]">
                {aiLoading && analyzingTrackId === track.id && aiProgressText
                  ? aiProgressText
                  : track.aiAnalyzed
                  ? 'Đã có bản dịch & slang (Cache)'
                  : 'Chưa phân tích AI'}
              </span>
              <button
                type="button"
                onClick={handleAnalyzeWithGemini}
                disabled={aiLoading && analyzingTrackId === track.id}
                className="px-3 py-1.5 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#C5A059]/20 cursor-pointer disabled:opacity-50"
              >
                {aiLoading && analyzingTrackId === track.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {aiLoading && analyzingTrackId === track.id
                    ? aiProgressText || 'Đang phân tích...'
                    : track.aiAnalyzed
                    ? 'Phân Tích Lại AI'
                    : 'Phân Tích AI (1 lần)'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Cột Phải: 3 Chế Độ Học */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-3 border border-[#C5A059]/25 bg-[#0E0C0A]">
            {[
              { id: 'karaoke' as MusicMode, label: '1. Karaoke & Slang' },
              { id: 'vocab' as MusicMode, label: `2. Từ Vựng (${track.vocab.length})` },
              { id: 'cloze' as MusicMode, label: '3. Lyric Cloze' },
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

          {/* CHẾ ĐỘ 1: KARAOKE ĐỒNG BỘ */}
          {mode === 'karaoke' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-2.5 max-h-[65vh] overflow-y-auto">
              {track.lines.length === 0 && (
                <div className="p-4 border border-[#C5A059]/25 bg-[#12100E] space-y-3">
                  <p className="text-xs text-[#C5A059] font-semibold">
                    Bài hát này chưa có lời. Bạn có thể dán lời (LRC hoặc văn bản thường) vào đây:
                  </p>
                  <textarea
                    rows={5}
                    value={inlineLyricsDraft}
                    onChange={(e) => setInlineLyricsDraft(e.target.value)}
                    placeholder="[00:12.00] Dán lời bài hát vào đây..."
                    className="w-full bg-[#191613] border border-[#C5A059]/25 px-3 py-2 text-xs text-[#ECE6D8] font-mono focus:outline-none focus:border-[#E2C88D]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveInlineLyrics}
                      disabled={!inlineLyricsDraft.trim()}
                      className="btn-brass px-4 py-1.5 text-xs uppercase tracking-wider cursor-pointer disabled:opacity-40"
                    >
                      Lưu Lời Bài Hát
                    </button>
                  </div>
                </div>
              )}
              {track.lines.map((line, idx) => {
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
                        onClick={() => handleLineClick(line.startSec)}
                        className="text-left flex-1 cursor-pointer group"
                      >
                        <div className="flex items-center gap-2 text-[10px] text-[#968D80] mb-1">
                          <span className="font-mono text-[#C5A059]">{formatSeconds(line.startSec)}</span>
                          <span className="opacity-0 group-hover:opacity-100 text-[#E2C88D] transition">
                            ▶ Tua tới câu này
                          </span>
                        </div>
                        <p
                          className={`text-sm sm:text-[15px] leading-relaxed ${
                            isActive ? 'text-[#F4E6C5] font-semibold' : 'text-[#ECE6D8]'
                          }`}
                        >
                          {line.en}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleLoopLine(line.id, line.startSec, line.endSec)}
                          title="Lặp 1 câu (A-B)"
                          className={`p-1.5 border text-xs cursor-pointer transition ${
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

          {/* CHẾ ĐỘ 2: TỪ VỰNG & IDIOM RÚT TRÍCH */}
          {mode === 'vocab' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#C5A059]/15">
                <p className="text-xs text-[#968D80]">
                  Lưu cụm từ hay vào Sổ Từ Vựng SRS để ôn tập lặp lại ngắt quãng.
                </p>
                {track.vocab.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSaveAllVocab}
                    className="px-3 py-1.5 border border-[#C5A059]/45 bg-[#C5A059]/12 text-[#E2C88D] text-xs font-semibold cursor-pointer hover:bg-[#C5A059]/20 shrink-0"
                  >
                    Lưu tất cả
                  </button>
                )}
              </div>

              {track.vocab.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <Music className="w-8 h-8 text-[#C5A059]/50 mx-auto" />
                  <p className="text-xs text-[#968D80]">
                    Chưa có từ vựng rút trích. Bấm &ldquo;Phân Tích AI (1 lần)&rdquo; ở bên trái để Gemini rút trích từ vựng &amp; idiom từ lời bài hát.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {track.vocab.map((item) => {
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

          {/* CHẾ ĐỘ 3: LYRIC CLOZE (NGHE ĐIỀN TỪ NHẬN XP) */}
          {mode === 'cloze' && (
            <div className="sanctuary-panel p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#C5A059]/15 pb-3">
                <div>
                  <h3 className="font-crest text-sm text-[#E2C88D]">Thử Thách Điền Lời Bài Hát</h3>
                  <p className="text-[11px] text-[#968D80] mt-0.5">
                    Nghe đoạn nhạc và điền từ còn thiếu để nhận XP &amp; giữ chuỗi ngày (không đổi Band IELTS).
                  </p>
                </div>
              </div>

              {clozeQuestions.length === 0 ? (
                <p className="text-xs text-[#968D80] py-6 text-center">
                  Bài hát này chưa đủ câu dài để tạo bài tập điền từ.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {clozeQuestions.map((q, idx) => {
                    const userVal = clozeInputs[q.id] || '';
                    const isCorrect = clozeChecked && isClozeAnswerMatch(userVal, q.answer);
                    const isWrong = clozeChecked && !isCorrect;
                    return (
                      <div key={q.id} className="p-3.5 border border-[#C5A059]/20 bg-[#12100E] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-crest text-[#C5A059]">
                            Câu {idx + 1} · {formatSeconds(q.startSec)}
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
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
