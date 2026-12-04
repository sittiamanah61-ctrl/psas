import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Maximize2,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  ExamSession,
  ExamSettings,
  Question,
  SCHOOL_LOGO_URL,
} from '../types/exam';
import { evaluateExam } from '../utils/grading';

interface ExamRoomProps {
  session: ExamSession;
  settings: ExamSettings;
  questions: Question[];
  onSyncProgress: (payload: {
    answers: Record<string, string>;
    answeredCount: number;
    currentQuestionIndex: number;
    violationCount: number;
    lastViolationReason: string;
    score: number;
    passed: boolean;
  }) => Promise<void>;
  onFinishExam: (payload: {
    status: 'submitted' | 'terminated_violation';
    answers: Record<string, string>;
    answeredCount: number;
    currentQuestionIndex: number;
    violationCount: number;
    lastViolationReason: string;
    score: number;
    passed: boolean;
  }) => Promise<void>;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ExamRoom: React.FC<ExamRoomProps> = ({
  session,
  settings,
  questions,
  onSyncProgress,
  onFinishExam,
}) => {
  const orderedQuestions = useMemo(() => {
    const active = questions.filter((q) => q.active !== false).sort((a, b) => a.number - b.number);
    if (!settings.shuffleQuestions) return active;
    // Deterministic shuffle per session id so order stays consistent on resume
    const copy = [...active];
    let seed = session.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) || 42;
    for (let i = copy.length - 1; i > 0; i--) {
      seed = (seed * 9301 + 49297) % 233280;
      const j = seed % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [questions, settings.shuffleQuestions, session.id]);

  const [answers, setAnswers] = useState<Record<string, string>>(session.answers || {});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [currentIndex, setCurrentIndex] = useState<number>(
    Math.min(session.currentQuestionIndex || 0, Math.max(0, orderedQuestions.length - 1))
  );
  const [violationCount, setViolationCount] = useState<number>(session.violationCount || 0);
  const [violationModalReason, setViolationModalReason] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(Boolean(document.fullscreenElement));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    settings.durationMinutes * 60
  );

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const violationCountRef = useRef(violationCount);
  violationCountRef.current = violationCount;
  const lastViolationReasonRef = useRef(session.lastViolationReason || '');
  const isSubmittingRef = useRef(false);
  const hasEnteredFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const lastViolationTimestampRef = useRef<number>(0);
  const syncTimerRef = useRef<number | null>(null);

  const requestFullscreenSafe = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        hasEnteredFullscreenRef.current = true;
        setIsFullscreen(true);
      }
    } catch {
      // Browser or iframe blocked programmatic fullscreen; student can click button
    }
  }, []);

  const exitFullscreenSafe = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  }, []);

  const computeCurrentPayload = useCallback(
    (nextAnswers: Record<string, string>, nextIdx: number, nextViolations: number, reason: string) => {
      const summary = evaluateExam(orderedQuestions, nextAnswers, settings.passingScore);
      const answeredCount = orderedQuestions.filter(
        (q) => (nextAnswers[q.id] || '').trim().length > 0
      ).length;
      return {
        answers: nextAnswers,
        answeredCount,
        currentQuestionIndex: nextIdx,
        violationCount: nextViolations,
        lastViolationReason: reason.slice(0, 200),
        score: summary.percentage,
        passed: summary.passed,
      };
    },
    [orderedQuestions, settings.passingScore]
  );

  const finalizeExam = useCallback(
    async (status: 'submitted' | 'terminated_violation', overrideViolations?: number, overrideReason?: string) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      const vCount = overrideViolations ?? violationCountRef.current;
      const vReason = overrideReason ?? lastViolationReasonRef.current;
      const payload = computeCurrentPayload(
        answersRef.current,
        currentIndexRef.current,
        vCount,
        vReason
      );
      await exitFullscreenSafe();
      await onFinishExam({ status, ...payload });
    },
    [computeCurrentPayload, exitFullscreenSafe, onFinishExam]
  );

  const registerViolation = useCallback(
    (reason: string) => {
      if (isSubmittingRef.current) return;
      const now = Date.now();
      // Debounce rapid multi-event bursts (e.g. blur + visibilitychange)
      if (now - lastViolationTimestampRef.current < 1500) {
        return;
      }
      lastViolationTimestampRef.current = now;

      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;
      lastViolationReasonRef.current = reason;
      setViolationCount(nextCount);

      if (nextCount >= settings.maxViolations) {
        setViolationModalReason(null);
        void finalizeExam('terminated_violation', nextCount, reason);
        return;
      }

      setViolationModalReason(reason);
      const payload = computeCurrentPayload(
        answersRef.current,
        currentIndexRef.current,
        nextCount,
        reason
      );
      void onSyncProgress(payload);
    },
    [computeCurrentPayload, finalizeExam, onSyncProgress, settings.maxViolations]
  );

  // Attempt entering fullscreen on exam start
  useEffect(() => {
    void requestFullscreenSafe();
  }, [requestFullscreenSafe]);

  // Countdown timer synced with session startedAt if available
  useEffect(() => {
    const startMs =
      session.startedAt &&
      typeof (session.startedAt as { toMillis?: () => number }).toMillis === 'function'
        ? (session.startedAt as { toMillis: () => number }).toMillis()
        : Date.now();
    const totalMs = settings.durationMinutes * 60 * 1000;

    const tick = () => {
      const elapsed = Date.now() - startMs;
      const leftSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      setRemainingSeconds(leftSec);
      if (leftSec <= 0 && !isSubmittingRef.current) {
        void finalizeExam('submitted', violationCountRef.current, lastViolationReasonRef.current);
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [session.startedAt, settings.durationMinutes, finalizeExam]);

  // Anti-copy, tab-locking, window blur, and fullscreen exit listeners
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        registerViolation('Berpindah tab atau menyembunyikan jendela ujian');
      }
    };

    const handleWindowBlur = () => {
      registerViolation('Meninggalkan fokus jendela ujian aktif');
    };

    const handleFullscreenChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        hasEnteredFullscreenRef.current = true;
      } else if (hasEnteredFullscreenRef.current && !isSubmittingRef.current) {
        registerViolation('Keluar dari mode layar penuh (Full Screen)');
      }
    };

    const showBlockedToast = (msg: string) => {
      setToastMessage(msg);
      window.setTimeout(() => setToastMessage(null), 2600);
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      e.preventDefault();
      showBlockedToast('Aksi salin/potong dinonaktifkan selama ujian.');
      registerViolation('Percobaan menyalin atau memotong konten soal');
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      showBlockedToast('Aksi tempel (paste) dinonaktifkan selama ujian.');
      registerViolation('Percobaan menempel teks dari luar ujian');
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      showBlockedToast('Klik kanan dinonaktifkan selama ujian.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      const isInputFocused =
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA';

      if (
        e.key === 'F12' ||
        e.key === 'PrintScreen' ||
        (isCtrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (isCtrlOrMeta && ['c', 'x', 'v', 'u', 's', 'p'].includes(key)) ||
        (isCtrlOrMeta && key === 'a' && !isInputFocused)
      ) {
        e.preventDefault();
        showBlockedToast('Pintasan keyboard ini dikunci selama ujian.');
        if (['c', 'x', 'v', 'u', 'i', 'j'].includes(key) || e.key === 'F12') {
          registerViolation(`Penggunaan pintasan terlarang (${e.key.toUpperCase()})`);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [registerViolation]);

  const scheduleSync = useCallback(
    (nextAnswers: Record<string, string>, nextIdx: number, immediate = false) => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
      const run = () => {
        const payload = computeCurrentPayload(
          nextAnswers,
          nextIdx,
          violationCountRef.current,
          lastViolationReasonRef.current
        );
        void onSyncProgress(payload);
      };
      if (immediate) {
        run();
      } else {
        syncTimerRef.current = window.setTimeout(run, 650);
      }
    },
    [computeCurrentPayload, onSyncProgress]
  );

  const currentQuestion = orderedQuestions[currentIndex];
  const answeredTotal = orderedQuestions.filter(
    (q) => (answers[q.id] || '').trim().length > 0
  ).length;

  const handleAnswerChange = (questionId: string, value: string, immediate = false) => {
    const updated = { ...answers, [questionId]: value };
    setAnswers(updated);
    scheduleSync(updated, currentIndex, immediate);
  };

  const handleNavigateQuestion = (idx: number) => {
    if (idx < 0 || idx >= orderedQuestions.length) return;
    setCurrentIndex(idx);
    scheduleSync(answers, idx, true);
  };

  const toggleFlag = (questionId: string) => {
    setFlaggedIds((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  };

  if (!currentQuestion) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
        <p className="text-sm text-slate-600">Tidak ada soal aktif dalam paket ujian ini.</p>
      </div>
    );
  }

  const hasSectionB = orderedQuestions.some((q) => q.section === 'B');
  const sectionLabel =
    currentQuestion.section === 'A'
      ? 'Bagian A · Pilihan Ganda'
      : currentQuestion.section === 'B'
        ? 'Bagian B · Isian Singkat'
        : hasSectionB
          ? 'Bagian C · Essay / Uraian'
          : 'Bagian B · Essay / Uraian';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col exam-protected">
      {/* Locked Full-Screen Exam Top Bar with Logo at Top-Left */}
      <header className="bg-white border-b border-slate-200 px-6 h-18 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={SCHOOL_LOGO_URL}
            alt="Logo SMK Integral Hidayatullah Marisa"
            referrerPolicy="no-referrer"
            className="w-12 h-12 object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              SMK Integral Hidayatullah Marisa
            </p>
            <p className="text-xs text-slate-500 truncate">
              {session.studentName} · {session.studentClass} · Absen {session.absenNumber}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          {!isFullscreen && (
            <button
              type="button"
              onClick={() => void requestFullscreenSafe()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Aktifkan Layar Penuh
            </button>
          )}

          {/* Integrity Counter */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums ${
              violationCount === 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {violationCount === 0 ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>
              Pelanggaran: {violationCount}/{settings.maxViolations}
            </span>
          </div>

          {/* Timer */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono text-sm font-bold tabular-nums ${
              remainingSeconds <= 300
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-slate-900 border-slate-900 text-white'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>{formatTime(remainingSeconds)}</span>
          </div>
        </div>
      </header>

      {/* Anti-Copy Toast */}
      {toastMessage && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="max-w-[1360px] w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 flex-1 items-start">
        {/* Question Card (8 cols) */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between min-h-[540px]">
          <div className="space-y-6">
            {/* Unboxed Question Metadata Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                  Soal #{currentQuestion.number}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#0F5C58]">{sectionLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.bab}</span>
                <span aria-hidden="true">·</span>
                <span>Tingkat: {currentQuestion.difficulty}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{currentQuestion.points} Poin</span>
              </div>

              <button
                type="button"
                onClick={() => toggleFlag(currentQuestion.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  flaggedIds[currentQuestion.id]
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                {flaggedIds[currentQuestion.id] ? 'Ditandai Ragu' : 'Tandai Ragu'}
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-500">Materi: {currentQuestion.topic}</p>
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 leading-relaxed">
                {currentQuestion.questionText}
              </h2>
            </div>

            {/* Answer Input Area */}
            {currentQuestion.section === 'A' ? (
              <div className="space-y-3 pt-2">
                {currentQuestion.options.map((optText, optIdx) => {
                  const letter = ['A', 'B', 'C', 'D', 'E'][optIdx] || optText.charAt(0);
                  const cleanText = optText.replace(/^[A-E]\.\s*/, '');
                  const selected = answers[currentQuestion.id] === letter;
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleAnswerChange(currentQuestion.id, letter, true)}
                      className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 cursor-pointer ${
                        selected
                          ? 'bg-[#0F5C58]/6 border-[#0F5C58] text-slate-900'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'bg-[#0F5C58] text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm sm:text-base leading-relaxed">{cleanText}</span>
                    </button>
                  );
                })}
              </div>
            ) : currentQuestion.section === 'B' ? (
              <div className="space-y-2 pt-2">
                <label
                  htmlFor={`input-${currentQuestion.id}`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Jawaban Isian Singkat
                </label>
                <input
                  id={`input-${currentQuestion.id}`}
                  type="text"
                  value={answers[currentQuestion.id] || ''}
                  onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, false)}
                  onCopy={(e) => e.preventDefault()}
                  onPaste={(e) => e.preventDefault()}
                  placeholder="Ketik jawaban singkat dan tepat di sini..."
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C58] focus:border-[#0F5C58] select-text"
                />
                <p className="text-xs text-slate-500">
                  Jawaban otomatis tersimpan dan dinilai langsung oleh sistem.
                </p>
              </div>
            ) : (
              <div className="space-y-2 pt-2">
                <label
                  htmlFor={`textarea-${currentQuestion.id}`}
                  className="block text-xs font-semibold text-slate-700"
                >
                  Jawaban Uraian (Essay)
                </label>
                <textarea
                  id={`textarea-${currentQuestion.id}`}
                  rows={7}
                  value={answers[currentQuestion.id] || ''}
                  onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, false)}
                  onCopy={(e) => e.preventDefault()}
                  onPaste={(e) => e.preventDefault()}
                  placeholder="Tuliskan uraian jawaban yang jelas, terstruktur, dan mencakup konsep utama..."
                  className="w-full px-4 py-3 border border-slate-300 rounded-xl text-sm sm:text-base text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F5C58] focus:border-[#0F5C58] select-text"
                />
                <p className="text-xs text-slate-500">
                  Sertakan kata kunci dan penjelasan langkah agar penilaian otomatis optimal.
                </p>
              </div>
            )}
          </div>

          {/* Bottom Question Navigation */}
          <div className="pt-8 mt-8 border-t border-slate-100 flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => handleNavigateQuestion(currentIndex - 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Sebelumnya
            </button>

            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {currentIndex + 1} / {orderedQuestions.length}
            </span>

            {currentIndex < orderedQuestions.length - 1 ? (
              <button
                type="button"
                onClick={() => handleNavigateQuestion(currentIndex + 1)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5C58] hover:bg-[#0B4643] rounded-lg cursor-pointer"
              >
                Selanjutnya
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowSubmitModal(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Kumpulkan Ujian
              </button>
            )}
          </div>
        </section>

        {/* Right Question Navigator & Summary (4 cols) */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">Navigasi Soal</h3>
              <span className="font-mono text-xs font-semibold text-[#0F5C58] tabular-nums">
                {answeredTotal}/{orderedQuestions.length} Terjawab
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C58] transition-all duration-200"
                style={{
                  width: `${
                    orderedQuestions.length > 0
                      ? Math.round((answeredTotal / orderedQuestions.length) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-9 lg:grid-cols-5 gap-2">
            {orderedQuestions.map((q, idx) => {
              const isAnswered = (answers[q.id] || '').trim().length > 0;
              const isFlagged = Boolean(flaggedIds[q.id]);
              const isCurrent = idx === currentIndex;

              let styleClass = 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50';
              if (isCurrent) {
                styleClass = 'bg-[#0F5C58] border-[#0F5C58] text-white font-bold';
              } else if (isFlagged) {
                styleClass = 'bg-amber-50 border-amber-400 text-amber-800 font-semibold';
              } else if (isAnswered) {
                styleClass = 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleNavigateQuestion(idx)}
                  className={`h-9 rounded-lg border font-mono text-xs tabular-nums transition-colors cursor-pointer ${styleClass}`}
                >
                  {q.number}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-2 border-t border-slate-100">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-400 inline-block" />
              Terjawab
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-100 border border-amber-400 inline-block" />
              Ragu
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#0F5C58] inline-block" />
              Aktif
            </span>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowSubmitModal(true)}
            className="w-full py-3 px-4 bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Selesai & Kumpulkan Jawaban
          </button>
        </aside>
      </div>

      {/* Violation Warning Modal (1/3 and 2/3) */}
      {violationModalReason && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-red-200 rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-red-800">
                  Peringatan Pelanggaran ({violationCount}/{settings.maxViolations})
                </h2>
                <p className="text-xs text-slate-600">Sistem Integritas Ujian Aktif</p>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-sm text-red-900">
              Terdeteksi pelanggaran: <strong>{violationModalReason}</strong>. Jika mencapai{' '}
              {settings.maxViolations} kali pelanggaran, ujian akan diakhiri secara otomatis.
            </div>

            <button
              type="button"
              onClick={() => {
                setViolationModalReason(null);
                void requestFullscreenSafe();
              }}
              className="w-full py-2.5 px-4 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Saya Mengerti & Kembali ke Layar Penuh
            </button>
          </div>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl space-y-5">
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Konfirmasi Pengumpulan Ujian
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Anda telah menjawab{' '}
                <strong className="font-mono text-slate-900 tabular-nums">
                  {answeredTotal} dari {orderedQuestions.length}
                </strong>{' '}
                soal. Setelah dikumpulkan, jawaban dikunci dan hasil penilaian langsung
                ditampilkan.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                Periksa Kembali
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() =>
                  void finalizeExam(
                    'submitted',
                    violationCountRef.current,
                    lastViolationReasonRef.current
                  )
                }
                className="px-5 py-2 text-sm font-semibold text-white bg-[#0F5C58] hover:bg-[#0B4643] rounded-lg transition-colors cursor-pointer"
              >
                {isSubmitting ? 'Menyimpan...' : 'Ya, Kumpulkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
