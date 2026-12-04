import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Printer,
  XCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
} from 'lucide-react';
import {
  ExamSession,
  ExamSettings,
  Question,
  SCHOOL_LOGO_URL,
  SMK_BADGE_URL,
} from '../types/exam';
import { evaluateExam } from '../utils/grading';
import { generateStudentResultPDF } from '../utils/pdfReport';

interface ExamResultViewProps {
  session: ExamSession;
  settings: ExamSettings;
  questions: Question[];
  onBackToPortal: () => void;
}

type ReviewFilter = 'all' | 'review' | 'correct';

export const ExamResultView: React.FC<ExamResultViewProps> = ({
  session,
  settings,
  questions,
  onBackToPortal,
}) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const summary = useMemo(
    () => evaluateExam(questions, session.answers || {}, session.passingScore || settings.passingScore),
    [questions, session.answers, session.passingScore, settings.passingScore]
  );

  // Respect teacher manual override if session.score differs from auto-graded percentage
  const displayScore = typeof session.score === 'number' ? session.score : summary.percentage;
  const displayPassed =
    typeof session.passed === 'boolean' ? session.passed : displayScore >= summary.passingScore;

  const filteredResults = useMemo(() => {
    if (filter === 'correct') return summary.results.filter((r) => r.isCorrect);
    if (filter === 'review') return summary.results.filter((r) => !r.isCorrect);
    return summary.results;
  }, [summary.results, filter]);

  const handleDownloadPDF = async () => {
    setDownloadingPdf(true);
    try {
      await generateStudentResultPDF(
        session,
        { ...summary, percentage: displayScore, passed: displayPassed },
        settings
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <main className="max-w-[1160px] mx-auto px-6 py-10 space-y-8">
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToPortal}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Portal Ujian
        </button>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Cetak Hasil
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPDF()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {downloadingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF Resmi'}
          </button>
        </div>
      </div>

      {/* Violation Auto-Termination Notice if applicable */}
      {session.status === 'terminated_violation' && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-start gap-3.5">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-red-900">
              Ujian Dihentikan Otomatis Karena Batas Pelanggaran ({session.violationCount}/
              {settings.maxViolations})
            </h2>
            <p className="text-sm text-red-800">
              Pelanggaran terakhir tercatat: {session.lastViolationReason || 'Keluar dari fokus ujian'}.
              Jawaban yang telah diisi tetap tersimpan dan dinilai secara otomatis.
            </p>
          </div>
        </div>
      )}

      {/* Official Result Card with Both Uploaded School Logos */}
      <section className="bg-white border border-slate-200 rounded-xl p-8 space-y-8 print-break-inside-avoid">
        {/* Official School Letterhead */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="flex items-center gap-4">
            <img
              src={SCHOOL_LOGO_URL}
              alt="Logo SMK Integral Hidayatullah Marisa"
              referrerPolicy="no-referrer"
              className="w-20 h-20 object-contain shrink-0"
            />
            <div>
              <p className="text-xs font-semibold text-[#0F5C58] tracking-wide">
                LAPORAN HASIL UJIAN RESMI
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                SMK Integral Hidayatullah Marisa
              </h1>
              <p className="text-sm text-slate-600">
                {settings.examTitle} · {settings.subject} ({settings.gradeLevel})
              </p>
            </div>
          </div>

          <img
            src={SMK_BADGE_URL}
            alt="SMK Bisa Hebat"
            referrerPolicy="no-referrer"
            className="h-14 sm:h-16 object-contain shrink-0"
          />
        </div>

        {/* Identity + Verdict Split */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          <div className="md:col-span-7 bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Identitas Peserta Ujian
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-y-2.5 gap-x-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Nama Lengkap</dt>
                <dd className="font-semibold text-slate-900">{session.studentName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Kelas</dt>
                <dd className="font-semibold text-slate-900">{session.studentClass}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">No. Absen / NIS</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {session.absenNumber}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Catatan Integritas</dt>
                <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                  {session.violationCount}/{settings.maxViolations} Pelanggaran
                </dd>
              </div>
            </dl>
            {session.teacherNote && (
              <div className="pt-3 border-t border-slate-200 text-xs text-[#0F5C58]">
                <strong>Catatan Guru:</strong> {session.teacherNote}
              </div>
            )}
          </div>

          {/* Score & Verdict Card */}
          <div
            className={`md:col-span-5 rounded-xl border p-6 flex flex-col justify-between ${
              displayPassed
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-red-50/70 border-red-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Nilai Akhir Ujian</span>
              <span
                className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                  displayPassed ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {displayPassed ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                {displayPassed ? 'LULUS' : 'TIDAK LULUS'}
              </span>
            </div>

            <div className="my-3">
              <p
                className={`font-mono text-5xl font-bold tabular-nums ${
                  displayPassed ? 'text-emerald-900' : 'text-red-900'
                }`}
              >
                {displayScore.toFixed(1)}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Skor Total: <span className="font-mono tabular-nums">{summary.totalScore}/{summary.maxScore}</span> Poin · KKM Minimal:{' '}
                <span className="font-mono tabular-nums">{summary.passingScore}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Section Breakdown */}
        <div
          className={`grid grid-cols-1 ${
            summary.sectionB.totalCount > 0 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
          } gap-4`}
        >
          <div className="border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Bagian A · Pilihan Ganda</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.sectionA.earned} / {summary.sectionA.max} Poin
            </p>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              {summary.sectionA.correctCount} dari {summary.sectionA.totalCount} soal benar
            </p>
          </div>
          {summary.sectionB.totalCount > 0 && (
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Bagian B · Isian Singkat</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {summary.sectionB.earned} / {summary.sectionB.max} Poin
              </p>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {summary.sectionB.correctCount} dari {summary.sectionB.totalCount} soal tepat
              </p>
            </div>
          )}
          <div className="border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">
              {summary.sectionB.totalCount > 0
                ? 'Bagian C · Essay / Uraian'
                : 'Bagian B · Essay / Uraian'}
            </p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.sectionC.earned} / {summary.sectionC.max} Poin
            </p>
            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
              {summary.sectionC.totalCount} soal uraian dievaluasi
            </p>
          </div>
        </div>
      </section>

      {/* Complete Pembahasan Section */}
      <section className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#0F5C58]" />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Pembahasan Lengkap Jawaban
              </h2>
              <p className="text-xs text-slate-500">
                Tinjau kunci jawaban, poin yang diperoleh, serta penjelasan setiap soal.
              </p>
            </div>
          </div>

          {/* Interactive Filter Segmented Control */}
          <div className="no-print flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({summary.results.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('review')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'review'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Perlu Review ({summary.results.filter((r) => !r.isCorrect).length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('correct')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                filter === 'correct'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tepat ({summary.results.filter((r) => r.isCorrect).length})
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredResults.map((item) => {
            const q = item.question;
            return (
              <article key={q.id} className="py-6 first:pt-2 last:pb-0 space-y-3 print-break-inside-avoid">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      Soal #{q.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {q.section === 'A'
                        ? 'Bagian A · Pilihan Ganda'
                        : q.section === 'B'
                          ? 'Bagian B · Isian Singkat'
                          : summary.sectionB.totalCount > 0
                            ? 'Bagian C · Essay'
                            : 'Bagian B · Essay'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.bab}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.difficulty}</span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {item.isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        Tepat
                      </span>
                    ) : item.isPartial ? (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <AlertTriangle className="w-4 h-4" />
                        Sebagian Tepat
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <XCircle className="w-4 h-4" />
                        Belum Tepat
                      </span>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-900 tabular-nums">
                      {item.earnedPoints}/{item.maxPoints} Poin
                    </span>
                  </div>
                </div>

                <p className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
                  {q.questionText}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3.5">
                    <p className="text-xs font-semibold text-slate-500 mb-1">Jawaban Anda</p>
                    <p className="text-slate-900 whitespace-pre-wrap">
                      {item.studentAnswer || '(Tidak dijawab)'}
                    </p>
                  </div>
                  <div className="bg-[#0F5C58]/5 border border-[#0F5C58]/20 rounded-lg p-3.5">
                    <p className="text-xs font-semibold text-[#0F5C58] mb-1">
                      Kunci / Acuan Ideal
                    </p>
                    <p className="text-slate-900 whitespace-pre-wrap">{q.correctAnswer}</p>
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <span className="font-semibold text-slate-900">Pembahasan: </span>
                  {q.explanation}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
};
