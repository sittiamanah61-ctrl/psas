import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  ShieldCheck,
  Monitor,
  Clock,
  FileText,
  AlertTriangle,
  ArrowRight,
  Lock,
  CheckCircle2,
  UserCheck,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  ExamSession,
  ExamSettings,
  Question,
  SMK_BADGE_URL,
} from '../types/exam';

interface AuthErrorState {
  code: string;
  message: string;
  canTryNewTab: boolean;
}

interface PortalHomeProps {
  user: User | null;
  settings: ExamSettings;
  questions: Question[];
  existingSession: ExamSession | null;
  authLoading: boolean;
  authError: AuthErrorState | null;
  startingExam: boolean;
  onSignIn: () => Promise<User | null>;
  onSignInRedirect: () => Promise<void>;
  onClearAuthError: () => void;
  onStartExam: (
    studentName: string,
    studentClass: string,
    absenNumber: string,
    allowLocalFallback?: boolean
  ) => Promise<void>;
  onResumeExam: () => void;
  onViewResult: () => void;
  onOpenTeacherPin: () => void;
}

const CLASS_OPTIONS = ['X DKV 1', 'X DKV 2', 'X DKV 3', 'X TKJ 1', 'X RPL 1'];

export const PortalHome: React.FC<PortalHomeProps> = ({
  user,
  settings,
  questions,
  existingSession,
  authLoading,
  authError,
  startingExam,
  onSignIn,
  onSignInRedirect,
  onClearAuthError,
  onStartExam,
  onResumeExam,
  onViewResult,
  onOpenTeacherPin,
}) => {
  const [studentName, setStudentName] = useState(user?.displayName || '');
  const [studentClass, setStudentClass] = useState('X DKV 1');
  const [absenNumber, setAbsenNumber] = useState('');
  const [formError, setFormError] = useState('');

  React.useEffect(() => {
    if (user?.displayName && !studentName) {
      setStudentName(user.displayName);
    }
  }, [user, studentName]);

  const activeQuestions = questions.filter((q) => q.active !== false);
  const pgCount = activeQuestions.filter((q) => q.section === 'A').length;
  const isianCount = activeQuestions.filter((q) => q.section === 'B').length;
  const essayCount = activeQuestions.filter((q) => q.section === 'C').length;
  const totalPoints = activeQuestions.reduce((acc, q) => acc + Number(q.points || 0), 0);

  const validateStudentForm = () => {
    if (!settings.isExamActive) {
      setFormError('Sesi ujian saat ini sedang ditutup oleh guru pengawas.');
      return null;
    }

    const cleanName = studentName.trim();
    const cleanClass = studentClass.trim();
    const cleanAbsen = absenNumber.trim();

    if (cleanName.length < BLUEPRINT_LIMITS.STUDENT_NAME_MIN) {
      setFormError('Masukkan nama lengkap siswa minimal 2 karakter.');
      return null;
    }
    if (cleanClass.length < BLUEPRINT_LIMITS.STUDENT_CLASS_MIN) {
      setFormError('Pilih atau isi kelas siswa.');
      return null;
    }
    if (cleanAbsen.length < BLUEPRINT_LIMITS.ABSEN_MIN) {
      setFormError('Masukkan nomor absen atau NIS peserta.');
      return null;
    }

    return {
      cleanName: cleanName.slice(0, BLUEPRINT_LIMITS.STUDENT_NAME_MAX),
      cleanClass: cleanClass.slice(0, BLUEPRINT_LIMITS.STUDENT_CLASS_MAX),
      cleanAbsen: cleanAbsen.slice(0, BLUEPRINT_LIMITS.ABSEN_MAX),
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const valid = validateStudentForm();
    if (!valid) return;

    if (!user) {
      const loggedInUser = await onSignIn();
      if (!loggedInUser) {
        // Fallback smoothly to local mode if user cancels or popup is blocked? Keep explicit choice visible!
        return;
      }
    }

    await onStartExam(valid.cleanName, valid.cleanClass, valid.cleanAbsen, false);
  };

  const handleStartLocalMode = async () => {
    setFormError('');
    const valid = validateStudentForm();
    if (!valid) return;
    onClearAuthError();
    await onStartExam(valid.cleanName, valid.cleanClass, valid.cleanAbsen, true);
  };

  return (
    <main className="max-w-[1280px] mx-auto px-6 py-10 space-y-12">
      {/* Hero Split Layout */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Institutional Overview */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-2 text-xs font-medium text-[#0F5C58]">
                <span>{settings.gradeLevel}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.subject}</span>
                <span aria-hidden="true">·</span>
                <span>Semester Ganjil</span>
              </div>
              <img
                src={SMK_BADGE_URL}
                alt="SMK Bisa Hebat"
                referrerPolicy="no-referrer"
                className="h-14 sm:h-16 object-contain shrink-0"
              />
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight max-w-2xl">
                {settings.examTitle}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                Sistem ujian berbasis web resmi SMK Integral Hidayatullah Marisa. Seluruh jawaban,
                progres pengerjaan, dan penilaian otomatis tersinkronisasi langsung dengan server
                pengawasan guru secara real-time.
              </p>
            </div>

            {/* Key Exam Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <FileText className="w-3.5 h-3.5 text-[#0F5C58]" />
                  <span>Jumlah Soal</span>
                </div>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {activeQuestions.length} Soal
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <Clock className="w-3.5 h-3.5 text-[#0F5C58]" />
                  <span>Durasi Ujian</span>
                </div>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {settings.durationMinutes} Menit
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5C58]" />
                  <span>Batas Lulus</span>
                </div>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  KKM {settings.passingScore}
                </p>
              </div>
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Batas Pelanggaran</span>
                </div>
                <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  Maks {settings.maxViolations}x
                </p>
              </div>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <span>
              {isianCount > 0
                ? `Komposisi: Bagian A (${pgCount} PG) · Bagian B (${isianCount} Isian) · Bagian C (${essayCount} Essay) · Total ${totalPoints} Poin`
                : `Komposisi: ${pgCount} Pilihan Ganda · ${essayCount} Essay · Total ${totalPoints} Poin`}
            </span>
            <button
              type="button"
              onClick={onOpenTeacherPin}
              className="inline-flex items-center gap-1.5 font-medium text-[#0F5C58] hover:underline cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              Masuk Dashboard Guru
            </button>
          </div>
        </div>

        {/* Right Student Entry Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
          {existingSession && existingSession.status !== 'in_progress' ? (
            <div className="space-y-6 my-auto">
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">
                  Status Sesi Terdaftar · {existingSession.studentClass}
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Ujian Telah Diselesaikan
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Peserta atas nama <strong className="text-slate-900">{existingSession.studentName}</strong> telah menyelesaikan ujian dengan nilai akhir{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {existingSession.score.toFixed(1)}
                  </strong>{' '}
                  ({existingSession.passed ? 'Lulus' : 'Tidak Lulus'}).
                </p>
              </div>

              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Status Akhir</span>
                  <span
                    className={`font-semibold ${
                      existingSession.passed ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {existingSession.passed ? 'LULUS' : 'TIDAK LULUS'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Catatan Pelanggaran</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {existingSession.violationCount}/{settings.maxViolations}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onViewResult}
                className="w-full py-3 px-5 bg-[#0F5C58] hover:bg-[#0B4643] text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                Lihat Pembahasan & Unduh PDF
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : existingSession && existingSession.status === 'in_progress' ? (
            <div className="space-y-6 my-auto">
              <div className="space-y-2">
                <p className="text-xs font-medium text-amber-700">
                  Sesi Ujian Aktif Ditemukan
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Lanjutkan Ujian Anda
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Sesi untuk <strong>{existingSession.studentName}</strong> ({existingSession.studentClass}) masih berlangsung dengan{' '}
                  <span className="font-mono tabular-nums">
                    {existingSession.answeredCount}/{existingSession.totalQuestions}
                  </span>{' '}
                  soal terjawab.
                </p>
              </div>
              <button
                type="button"
                onClick={onResumeExam}
                className="w-full py-3 px-5 bg-[#0F5C58] hover:bg-[#0B4643] text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                Masuk Kembali ke Ruang Ujian (Layar Penuh)
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Identitas Peserta Ujian
                </h2>
                <p className="text-xs text-slate-500">
                  Lengkapi data diri sebelum memasuki mode ujian layar penuh.
                </p>
              </div>

              {/* Google Account Sync Status */}
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  {user ? (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          Akun Google Terverifikasi
                        </p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">
                          Sinkronisasi Akun Google
                        </p>
                        <p className="text-xs text-slate-500">
                          Opsional · Disarankan untuk sinkronisasi Firebase lintas perangkat
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={() => void onSignIn()}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0F5C58] border border-[#0F5C58] rounded-md hover:bg-[#0F5C58]/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {authLoading ? 'Memproses...' : 'Hubungkan Google'}
                      </button>
                    </>
                  )}
                </div>

                {authError && !user && (
                  <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-xs text-amber-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>{authError.message}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {authError.canTryNewTab && (
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 bg-white border border-amber-300 text-amber-900 font-semibold rounded hover:bg-amber-100 transition-colors"
                        >
                          Buka di Tab Baru
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void onSignInRedirect()}
                        className="px-2.5 py-1 bg-white border border-amber-300 text-amber-900 font-semibold rounded hover:bg-amber-100 transition-colors cursor-pointer"
                      >
                        Coba Login Redirect
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="student-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nama Lengkap Siswa
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.STUDENT_NAME_MAX}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Contoh: Ahmad Fauzan"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C58] focus:border-[#0F5C58]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="student-class"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Kelas
                    </label>
                    <select
                      id="student-class"
                      value={studentClass}
                      onChange={(e) => setStudentClass(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5C58] focus:border-[#0F5C58]"
                    >
                      {CLASS_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="student-absen"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      No. Absen / NIS
                    </label>
                    <input
                      id="student-absen"
                      type="text"
                      required
                      maxLength={BLUEPRINT_LIMITS.ABSEN_MAX}
                      value={absenNumber}
                      onChange={(e) => setAbsenNumber(e.target.value)}
                      placeholder="Contoh: 07"
                      className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0F5C58] focus:border-[#0F5C58]"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="submit"
                  disabled={startingExam || !settings.isExamActive}
                  className="w-full py-3 px-5 bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {!settings.isExamActive
                    ? 'Ujian Sedang Ditutup Guru'
                    : startingExam
                      ? 'Menyiapkan Ruang Ujian...'
                      : user
                        ? 'Mulai Ujian Layar Penuh'
                        : 'Masuk Google & Mulai Ujian'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                {!user && settings.isExamActive && (
                  <button
                    type="button"
                    disabled={startingExam}
                    onClick={() => void handleStartLocalMode()}
                    className="w-full py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    Mulai Ujian Tanpa Login Google (Mode Lokal)
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Integrity Rules Section */}
      <section id="tata-tertib" className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="max-w-2xl space-y-1.5">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            Tata Tertib & Pengawasan Integritas Ujian
          </h2>
          <p className="text-sm text-slate-600">
            Sistem keamanan aktif secara otomatis sejak tombol mulai ditekan hingga lembar jawaban
            dikumpulkan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Monitor className="w-4 h-4 text-[#0F5C58]" />
              <span>01. Mode Layar Penuh Wajib</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ujian berjalan dalam mode layar penuh (Full Screen). Keluar dari mode layar penuh
              selama ujian berlangsung akan tercatat sebagai pelanggaran integritas.
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-[#0F5C58]" />
              <span>02. Anti-Copy & Penguncian Tab</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Seleksi teks soal, klik kanan, salin-tempel (Ctrl+C/V), inspeksi elemen, serta
              perpindahan tab atau jendela browser dikunci dan dipantau secara langsung.
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span>03. Batas 3x Pelanggaran Berakhir</span>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Apabila pelanggaran mencapai {settings.maxViolations} kali, ujian dihentikan secara
              otomatis, nilai langsung dikunci ke database, dan laporan hasil ditampilkan.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
};
