import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeGameDialogueWithGemini,
  analyzeMusicLyricsWithGemini,
  cleanAudioMimeType,
  discoverAvailableGeminiModels,
  evaluateShadowingWithGemini,
  evaluateWithGemini,
  extractJsonObject,
  parseAndNormalizeGeminiFeedback,
  resetGeminiModelCache,
  resolveBatchLineIndex,
  testGeminiConnection,
  transcribeAudioWithGemini,
} from '../gemini';
import { extractSupabaseErrorMessage } from '../supabase';

describe('Gemini AI Parser & Security (gemini.ts)', () => {
  afterEach(() => {
    resetGeminiModelCache();
    vi.restoreAllMocks();
  });

  it('bóc tách JSON bọc trong markdown code fence', () => {
    const raw = 'Đây là kết quả:\n```json\n{"overallBand": 6.5}\n```\nChúc bạn học tốt!';
    expect(extractJsonObject(raw)).toBe('{"overallBand": 6.5}');
  });

  it('chuẩn hóa điểm số vào thang [0, 9] bội số 0.5 và lọc mảng chuỗi hợp lệ', () => {
    const raw = JSON.stringify({
      overallBand: 11.4,
      criteria: [
        { name: 'Task Response', score: -2, commentVi: 'Cần mở rộng ý' },
        { name: 'Coherence', score: 6.3, commentVi: 'Mạch lạc tốt' },
        { name: '', score: 5 }, // bị loại vì thiếu tên
      ],
      strengthsVi: ['Ý rõ', '', 42],
      improvementsVi: null,
      upgradedVersionEn: '  Upgraded essay text.  ',
    });

    const parsed = parseAndNormalizeGeminiFeedback(raw);
    expect(parsed.overallBand).toBe(9);
    expect(parsed.criteria).toHaveLength(2);
    expect(parsed.criteria[0].score).toBe(0);
    expect(parsed.criteria[1].score).toBe(6.5);
    expect(parsed.strengthsVi).toEqual(['Ý rõ']);
    expect(parsed.improvementsVi.length).toBeGreaterThan(0);
    expect(parsed.upgradedVersionEn).toBe('Upgraded essay text.');
    expect(parsed.encouragementVi.length).toBeGreaterThan(0);
  });

  it('báo lỗi rõ ràng khi AI trả JSON hỏng hoặc thiếu criteria', () => {
    expect(() => parseAndNormalizeGeminiFeedback('{broken json')).toThrow(/JSON hợp lệ/i);
    expect(() => parseAndNormalizeGeminiFeedback('{"overallBand": 6.0, "criteria": []}')).toThrow(
      /thiếu điểm các tiêu chí/i
    );
  });

  it('gửi API key qua HTTP header x-goog-api-key thay vì URL query ?key=', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    overallBand: 6.0,
                    criteria: [{ name: 'LR', score: 6.0, commentVi: 'Ổn' }],
                    strengthsVi: ['Tốt'],
                    improvementsVi: ['Thêm collocation'],
                    upgradedVersionEn: 'Sample upgraded.',
                    encouragementVi: 'Cố lên!',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await evaluateWithGemini({
      apiKey: 'AIza-secret-test-key',
      skill: 'writing',
      promptTitle: 'Test',
      promptText: 'Write an essay',
      userResponse: 'This is a sample essay response with enough content.',
    });

    expect(res.overallBand).toBe(6.0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain('AIza-secret-test-key');
    expect(url).not.toContain('?key=');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-secret-test-key');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('giữ lại transcriptEn khi parseAndNormalizeGeminiFeedback nhận được từ phản hồi audio', () => {
    const raw = JSON.stringify({
      overallBand: 6.0,
      transcriptEn: '  I usually drink coffee in the morning before studying.  ',
      criteria: [{ name: 'Fluency & Coherence', score: 6.0, commentVi: 'Trôi chảy' }],
      strengthsVi: ['Phát âm rõ'],
      improvementsVi: ['Kéo dài câu trả lời'],
      upgradedVersionEn: 'I tend to have a cup of coffee every morning.',
      encouragementVi: 'Tiếp tục phát huy!',
    });

    const parsed = parseAndNormalizeGeminiFeedback(raw);
    expect(parsed.transcriptEn).toBe('I usually drink coffee in the morning before studying.');
  });

  it('evaluateWithGemini đính kèm inlineData audio đã chuẩn hóa mimeType khi có audioBlob', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    overallBand: 6.5,
                    transcriptEn: 'Hello, my name is Phong and I live in Hanoi.',
                    criteria: [{ name: 'Pronunciation', score: 6.5, commentVi: 'Rõ ràng' }],
                    strengthsVi: ['Tự nhiên'],
                    improvementsVi: ['Thêm từ nối'],
                    upgradedVersionEn: 'Hi, I am Phong, currently residing in Hanoi.',
                    encouragementVi: 'Rất tốt!',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const audioBlob = new Blob(['fake-opus-audio'], { type: 'audio/webm;codecs=opus' });
    const res = await evaluateWithGemini({
      apiKey: 'AIza-audio-key',
      skill: 'speaking',
      promptTitle: 'Hometown',
      promptText: 'Tell me about your hometown.',
      userResponse: '',
      audioBlob,
    });

    expect(res.overallBand).toBe(6.5);
    expect(res.transcriptEn).toBe('Hello, my name is Phong and I live in Hanoi.');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-audio-key');
    const body = JSON.parse(String(init.body));
    const parts = body.contents[0].parts;
    expect(parts).toHaveLength(2);
    expect(parts[1].inlineData.mimeType).toBe('audio/webm');
    expect(parts[1].inlineData.data).toBe(btoa('fake-opus-audio'));
  });

  it('transcribeAudioWithGemini trả về chuỗi đã làm sạch và báo lỗi khi AI không nghe rõ', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: '```text\nI enjoy reading books in the evening.\n```' }],
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '   ' }] } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const blob = new Blob(['sample-mp4'], { type: 'audio/mp4;codecs=mp4a.40.2' });
    const text = await transcribeAudioWithGemini({
      apiKey: 'AIza-stt-key',
      audioBlob: blob,
      promptHint: 'Hobbies',
    });
    expect(text).toBe('I enjoy reading books in the evening.');

    await expect(
      transcribeAudioWithGemini({
        apiKey: 'AIza-stt-key',
        audioBlob: blob,
      })
    ).rejects.toThrow(/Không nghe rõ lời nói/i);
  });

  it('cleanAudioMimeType chuẩn hóa video/mp4 và fallback WebKit an toàn', () => {
    expect(cleanAudioMimeType('video/mp4')).toBe('audio/mp4');
    expect(cleanAudioMimeType('audio/mp4;codecs=mp4a.40.2')).toBe('audio/mp4');
    expect(cleanAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
    expect(cleanAudioMimeType('')).toBe('audio/mp4');
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
    });
    expect(cleanAudioMimeType('')).toBe('audio/webm');
  });

  it('phân biệt lỗi HTTP 400 (text vs audio) / 401 / 429 / 503 và API_KEY_INVALID thay vì gộp chung', async () => {
    const callWriting = () =>
      evaluateWithGemini({
        apiKey: 'AIza-test',
        skill: 'writing',
        promptTitle: 'Test',
        promptText: 'Prompt',
        userResponse: 'Enough words for writing evaluation test.',
      });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => '{"error":{"message":"Invalid JSON payload"}}',
      })
    );
    await expect(callWriting()).rejects.toThrow(/Yêu cầu gửi lên Gemini AI chưa hợp lệ \(400\).*Invalid JSON payload/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => 'Invalid audio payload',
      })
    );
    await expect(
      evaluateWithGemini({
        apiKey: 'AIza-test',
        skill: 'speaking',
        promptTitle: 'Test',
        promptText: 'Prompt',
        userResponse: '',
        audioBlob: new Blob(['fake-audio'], { type: 'audio/webm' }),
      })
    ).rejects.toThrow(/định dạng âm thanh.*400.*Invalid audio payload/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => '{"error":{"status":"INVALID_ARGUMENT","message":"API key not valid"}}',
      })
    );
    await expect(callWriting()).rejects.toThrow(/API Key không hợp lệ/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        text: async () => 'Quota exceeded',
      })
    );
    await expect(callWriting()).rejects.toThrow(/hạn mức.*429/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        text: async () => 'Service unavailable',
      })
    );
    await expect(callWriting()).rejects.toThrow(/quá tải.*503/i);
  });

  it('bắt lỗi response.json() hỏng và kiểm tra promptFeedback.blockReason / finishReason', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected end of JSON');
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          promptFeedback: { blockReason: 'SAFETY' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"partial":' }] } }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const call = () =>
      evaluateWithGemini({
        apiKey: 'AIza-test',
        skill: 'writing',
        promptTitle: 'Test',
        promptText: 'Prompt',
        userResponse: 'Enough words for writing evaluation test.',
      });

    await expect(call()).rejects.toThrow(/JSON không hợp lệ/i);
    await expect(call()).rejects.toThrow(/bộ lọc an toàn/i);
    await expect(call()).rejects.toThrow(/MAX_TOKENS/i);
    await expect(call()).rejects.toThrow(/SAFETY/i);
  });

  it('discoverAvailableGeminiModels lọc bỏ gemma-, -image, learnlm, deep-research, -exp và ưu tiên flash-lite hơn flash', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        models: [
          { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/learnlm-2.0-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-deep-research', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.0-flash-exp', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const models = await discoverAvailableGeminiModels('AIza-discover-test');
    expect(models).not.toContain('gemma-3-27b-it');
    expect(models).not.toContain('gemini-2.5-flash-image');
    expect(models).not.toContain('learnlm-2.0-flash');
    expect(models).not.toContain('gemini-deep-research');
    expect(models).not.toContain('gemini-2.0-flash-exp');
    expect(models).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ]);
  });

  it('tự động fallback sang Vertex AI Express Mode khi dùng khóa AQ. bị 401/403 ở AI Studio', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('generativelanguage.googleapis.com')) {
        return {
          ok: false,
          status: 401,
          text: async () => '{"error":{"message":"API key not valid"}}',
        };
      }
      if (url.includes('aiplatform.googleapis.com/v1/publishers/google/models/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'OK' }] } }],
          }),
        };
      }
      return { ok: false, status: 404, text: async () => 'Not found' };
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await testGeminiConnection('AQ.Ab8RN6-fake-vertex-express-key');
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/Vertex Express/i);

    const vertexCall = fetchMock.mock.calls.find(([u]) =>
      String(u).startsWith('https://aiplatform.googleapis.com/v1/publishers/google/models/')
    );
    expect(vertexCall).toBeDefined();
    const [, init] = vertexCall as [string, RequestInit];
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('AQ.Ab8RN6-fake-vertex-express-key');
  });

  it('testGeminiConnection không gọi discovery lặp lại 2 lần và giữ lỗi 503 nếu vòng 2 chỉ trả 404', async () => {
    let modelsEndpointCalls = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/v1beta/models?pageSize=')) {
        modelsEndpointCalls += 1;
        return {
          ok: true,
          json: async () => ({
            models: [{ name: 'models/gemini-custom-extra', supportedGenerationMethods: ['generateContent'] }],
          }),
        };
      }
      if (url.includes('gemini-custom-extra')) {
        return { ok: false, status: 404, text: async () => 'Model not found' };
      }
      return { ok: false, status: 503, text: async () => 'Service overloaded' };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testGeminiConnection('AIza-no-double-discovery');
    expect(res.ok).toBe(false);
    expect(modelsEndpointCalls).toBe(1);
    expect(res.message).toMatch(/503/);
  });

  it('evaluateShadowingWithGemini dùng parseJsonSafe báo lỗi tiếng Việt rõ ràng khi JSON hỏng', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{not valid json' }] } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      evaluateShadowingWithGemini({
        apiKey: 'AIza-shadow-test',
        speaker: 'Arthur',
        targetLineEn: "I guess I'm afraid.",
        userTranscript: "I guess I'm afraid.",
      })
    ).rejects.toThrow(/chấm phát âm Shadowing.*định dạng JSON/i);
  });

  it('resolveBatchLineIndex ánh xạ chính xác index cục bộ 0..n-1 ở lô b >= 1 và không ghi đè lô 0', () => {
    const batch1Indices = [20, 21, 22, 23, 24];
    expect(resolveBatchLineIndex(0, 0, batch1Indices)).toBe(20);
    expect(resolveBatchLineIndex(4, 4, batch1Indices)).toBe(24);
    expect(resolveBatchLineIndex(22, 2, batch1Indices)).toBe(22);
    expect(resolveBatchLineIndex(999, 1, batch1Indices)).toBe(21);
    expect(resolveBatchLineIndex(undefined, 3, batch1Indices)).toBe(23);
  });

  it('analyzeMusicLyricsWithGemini map đúng batch b >= 1 khi AI đánh lại index từ 0, gom vocab nhiều lô, auto-split khi MAX_TOKENS và hỗ trợ resume', async () => {
    const lines = Array.from({ length: 24 }, (_, i) => ({
      id: `m_${i}`,
      startSec: i * 3,
      en: `English lyric line ${i}`,
      // Giả lập 2 dòng đầu đã dịch từ lần trước để kiểm tra resume
      ...(i < 2 ? { vi: `Bản dịch cũ ${i}` } : {}),
    }));

    // Còn 22 dòng chưa dịch (indices 2..23) -> Batch 1: 20 dòng (2..21), Batch 2: 2 dòng (22..23)
    // Giả lập Batch 1 gặp MAX_TOKENS ở lần gọi đầu -> tự chia đôi thành 10 dòng (2..11) + 10 dòng (12..21)
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"lines":[' }] } }],
          }),
        };
      }
      if (callCount === 2) {
        // Nửa đầu của Batch 1 (indices 2..11), AI trả index cục bộ 0..9
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: Array.from({ length: 10 }, (_, idx) => ({
                          index: idx,
                          vi: `Dịch dòng ${2 + idx}`,
                        })),
                        vocab: [
                          { word: 'hang in there', meaningVi: 'kiên trì lên', ipa: '', pos: 'idiom', exampleEn: 'Hang in there.', exampleVi: 'Kiên trì lên.' },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      if (callCount === 3) {
        // Nửa sau của Batch 1 (indices 12..21), AI trả index cục bộ 0..9
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: Array.from({ length: 10 }, (_, idx) => ({
                          index: idx,
                          vi: `Dịch dòng ${12 + idx}`,
                        })),
                        vocab: [
                          { word: 'Hang In There', meaningVi: 'trùng từ nên phải khử trùng', ipa: '', pos: 'idiom', exampleEn: 'Hang in there.', exampleVi: 'Kiên trì lên.' },
                          { word: 'break down', meaningVi: 'suy sụp', ipa: '', pos: 'cụm động từ', exampleEn: 'I break down.', exampleVi: 'Tôi suy sụp.' },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      // Batch 2 (indices 22..23), AI trả index cục bộ 0..1
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      lines: [
                        { index: 0, vi: 'Dịch dòng 22' },
                        { index: 1, vi: 'Dịch dòng 23' },
                      ],
                      vocab: [
                        { word: 'fade away', meaningVi: 'tan biến dần', ipa: '', pos: 'cụm động từ', exampleEn: 'Fade away.', exampleVi: 'Tan biến dần.' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await analyzeMusicLyricsWithGemini({
      apiKey: 'AIza-music-batch-test',
      title: 'Test Song',
      artist: 'Test Artist',
      lines,
    });

    // Giữ nguyên 2 câu đã dịch từ trước (resume)
    expect(res.lines[0].vi).toBe('Bản dịch cũ 0');
    expect(res.lines[1].vi).toBe('Bản dịch cũ 1');
    // Tất cả 22 câu còn lại được dịch đúng vị trí, không ghi đè lên dòng 0..1
    for (let i = 2; i < 24; i++) {
      expect(res.lines[i].vi).toBe(`Dịch dòng ${i}`);
    }
    // Vocab được gom từ nhiều lô và khử trùng theo chữ thường
    expect(res.vocab.map((v) => v.word)).toEqual(['hang in there', 'break down', 'fade away']);
  });

  it('analyzeGameDialogueWithGemini giữ đúng index ở lô sau và khử trùng từ vựng nhiều lô', async () => {
    const lines = Array.from({ length: 22 }, (_, i) => ({
      id: `g_${i}`,
      startSec: i * 2,
      speaker: 'Nhân vật',
      en: `Dialogue line ${i}`,
    }));

    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: Array.from({ length: 20 }, (_, i) => ({
                          index: i,
                          speaker: 'Arthur',
                          vi: `Thoại ${i}`,
                        })),
                        vocab: [{ word: 'watch your back', meaningVi: 'cẩn thận sau lưng', ipa: '', pos: 'cụm giao tiếp', exampleEn: 'Watch your back.', exampleVi: 'Cẩn thận sau lưng.' }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      lines: [
                        { index: 0, speaker: 'Sister', vi: 'Thoại 20' },
                        { index: 1, speaker: 'Arthur', vi: 'Thoại 21' },
                      ],
                      vocab: [{ word: 'take a gamble', meaningVi: 'đánh cược', ipa: '', pos: 'idiom', exampleEn: 'Take a gamble.', exampleVi: 'Đánh cược.' }],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await analyzeGameDialogueWithGemini({
      apiKey: 'AIza-game-batch-test',
      gameTitle: 'RDR2',
      sceneTitle: 'Station',
      lines,
    });

    expect(res.lines[0].vi).toBe('Thoại 0');
    expect(res.lines[0].speaker).toBe('Arthur');
    expect(res.lines[20].vi).toBe('Thoại 20');
    expect(res.lines[20].speaker).toBe('Sister');
    expect(res.lines[21].vi).toBe('Thoại 21');
    expect(res.vocab.map((v) => v.word)).toEqual(['watch your back', 'take a gamble']);
  });

  it('extractSupabaseErrorMessage đọc chính xác cả Error, Error subclass có code/details/hint lẫn PostgrestError (plain object)', () => {
    expect(extractSupabaseErrorMessage(new Error('Network timeout'))).toBe('Network timeout');
    const errSubclass = Object.assign(new Error('permission denied for table user_media_items'), {
      code: '42501',
      details: 'role authenticated lacks SELECT',
      hint: 'Grant privileges',
    });
    expect(extractSupabaseErrorMessage(errSubclass)).toBe(
      '[42501] permission denied for table user_media_items — role authenticated lacks SELECT — Grant privileges'
    );
    expect(
      extractSupabaseErrorMessage({
        code: '42501',
        message: 'permission denied for table profiles',
        details: 'role authenticated has no privilege',
        hint: 'Run grant statements',
      })
    ).toBe('[42501] permission denied for table profiles — role authenticated has no privilege — Run grant statements');
    expect(extractSupabaseErrorMessage({ code: 'PGRST116', message: 'No rows' })).toBe('[PGRST116] No rows');
    expect(extractSupabaseErrorMessage(null)).toBe('');
    expect(extractSupabaseErrorMessage(undefined)).toBe('');
  });

  it('không gửi thinkingConfig ở lần gọi đầu tiên, tự gỡ responseMimeType khi gặp 400 và thành công', async () => {
    let calls = 0;
    const seenThinkingConfigs: unknown[] = [];
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      calls += 1;
      const body = JSON.parse(String(init?.body || '{}'));
      const cfg = body.generationConfig || {};
      seenThinkingConfigs.push(cfg.thinkingConfig);
      if (cfg.responseMimeType) {
        return {
          ok: false,
          status: 400,
          text: async () => 'JSON mode is not enabled for this model',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      clarityScore: 88,
                      transcriptEn: 'Hello there.',
                      pronunciationVi: 'Rõ ràng.',
                      intonationVi: 'Tự nhiên.',
                      tipVi: 'Giữ nhịp đều.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await evaluateShadowingWithGemini({
      apiKey: 'AIza-400-chain-test',
      speaker: 'Arthur',
      targetLineEn: 'Hello there.',
      userTranscript: 'Hello there.',
    });
    expect(res.clarityScore).toBe(88);
    expect(calls).toBe(2);
    expect(seenThinkingConfigs).toEqual([undefined, undefined]);
  });

  it('ưu tiên gemini-2.5-flash-lite và chuyển sang model kế tiếp khi model đầu lỗi 400 (không phải API key/chặn vùng)', async () => {
    const calledUrls: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      calledUrls.push(url);
      if (url.includes('gemini-2.5-flash-lite')) {
        return {
          ok: false,
          status: 400,
          text: async () => '{"error":{"message":"Bad request on flash-lite"}}',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      clarityScore: 90,
                      transcriptEn: 'Hello.',
                      pronunciationVi: 'Tốt.',
                      intonationVi: 'Tự nhiên.',
                      tipVi: 'Giữ nguyên.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await evaluateShadowingWithGemini({
      apiKey: 'AIza-fallback-400',
      speaker: 'Arthur',
      targetLineEn: 'Hello.',
      userTranscript: 'Hello.',
    });
    expect(res.clarityScore).toBe(90);
    // 2 lần thử trên gemini-2.5-flash-lite (có và không responseMimeType), rồi chuyển sang gemini-2.5-flash
    expect(calledUrls).toHaveLength(3);
    expect(calledUrls[0]).toContain('gemini-2.5-flash-lite');
    expect(calledUrls[1]).toContain('gemini-2.5-flash-lite');
    expect(calledUrls[2]).toContain('gemini-2.5-flash');
  });

  it('dừng ngay lập tức khi 400 là lỗi chặn vùng và hiển thị chi tiết thật từ Google', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: async () => '{"error":{"message":"User location is not supported for the API use."}}',
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      evaluateShadowingWithGemini({
        apiKey: 'AIza-region-block',
        speaker: 'Arthur',
        targetLineEn: 'Hello.',
        userTranscript: 'Hello.',
      })
    ).rejects.toThrow(/Yêu cầu gửi lên Gemini AI chưa hợp lệ \(400\) — User location is not supported for the API use\./);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('analyzeMusicLyricsWithGemini tự chia nhỏ batch khi gặp lỗi RECITATION', async () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({
      id: `pf_${i}`,
      startSec: i * 2,
      en: `Poker face line ${i}`,
    }));

    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [{ finishReason: 'RECITATION', content: { parts: [] } }],
          }),
        };
      }
      if (call === 2) {
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: Array.from({ length: 4 }, (_, idx) => ({
                          index: idx,
                          vi: `Dịch ${idx}`,
                        })),
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      lines: Array.from({ length: 4 }, (_, idx) => ({
                        index: 4 + idx,
                        vi: `Dịch ${4 + idx}`,
                      })),
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await analyzeMusicLyricsWithGemini({
      apiKey: 'AIza-recitation-split',
      title: 'Poker Face',
      artist: 'Lady Gaga',
      lines,
    });
    expect(call).toBe(3);
    for (let i = 0; i < 8; i++) {
      expect(res.lines[i].vi).toBe(`Dịch ${i}`);
    }
  });

  it('analyzeMusicLyricsWithGemini map chính xác khi AI đánh lại index 1-based (1..N) ở lô b >= 1', async () => {
    const lines = Array.from({ length: 24 }, (_, i) => ({
      id: `m1_${i}`,
      startSec: i * 2,
      en: `Lyric line ${i}`,
    }));

    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: Array.from({ length: 20 }, (_, idx) => ({
                          index: idx,
                          vi: `Bản dịch ${idx}`,
                        })),
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      // Lô 2 (indices 20..23): AI trả về 1-based relative index 1, 2, 3, 4
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      lines: [
                        { index: 1, vi: 'Bản dịch 20' },
                        { index: 2, vi: 'Bản dịch 21' },
                        { index: 3, vi: 'Bản dịch 22' },
                        { index: 4, vi: 'Bản dịch 23' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await analyzeMusicLyricsWithGemini({
      apiKey: 'AIza-one-based-batch',
      title: 'One Based Song',
      artist: 'Artist',
      lines,
    });

    for (let i = 0; i < 24; i++) {
      expect(res.lines[i].vi).toBe(`Bản dịch ${i}`);
    }
  });

  it('analyzeMusicLyricsWithGemini chia nhỏ cả lô 2 câu xuống 1 câu khi gặp RECITATION', async () => {
    const lines = [
      { id: 'pf_a', startSec: 0, en: "Can't read my poker face" },
      { id: 'pf_b', startSec: 3, en: "She's got me like nobody" },
    ];

    let call = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return {
          ok: true,
          json: async () => ({
            candidates: [{ finishReason: 'RECITATION', content: { parts: [] } }],
          }),
        };
      }
      const idx = call - 2;
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      lines: [{ index: idx, vi: `Dịch đơn ${idx}` }],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await analyzeMusicLyricsWithGemini({
      apiKey: 'AIza-recitation-2-to-1',
      title: 'Poker Face',
      artist: 'Lady Gaga',
      lines,
    });
    expect(call).toBe(3);
    expect(res.lines[0].vi).toBe('Dịch đơn 0');
    expect(res.lines[1].vi).toBe('Dịch đơn 1');
  });
});
