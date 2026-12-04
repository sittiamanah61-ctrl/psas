import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  FileUp,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_TEACHER_EMAIL,
  ExamSession,
  ExamSettings,
  Question,
  QuestionDifficulty,
  QuestionSection,
} from '../types/exam';
import { evaluateExam, parseQuestionsFromDocumentText } from '../utils/grading';

interface AuthErrorState {
  code: string;
  message: string;
  canTryNewTab: boolean;
}

interface TeacherDashboardProps {
  user: User | null;
  isAdminUser: boolean;
  authError: AuthErrorState | null;
  sessions: ExamSession[];
  questions: Question[];
  settings: ExamSettings;
  onSignIn: () => Promise<User | null>;
  onSignInRedirect: () => Promise<void>;
  onSeedDefaultQuestions: () => Promise<void>;
  onSaveQuestion: (
    q: Omit<Question, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => Promise<void>;
  onDeleteQuestion: (questionId: string) => Promise<void>;
  onBulkImportQuestions: (list: Omit<Question, 'createdAt' | 'updatedAt'>[]) => Promise<void>;
  onSaveSettings: (nextSettings: Omit<ExamSettings, 'updatedAt'>) => Promise<void>;
  onUpdateSessionGrade: (
    sessionId: string,
    score: number,
    passed: boolean,
    teacherNote: string
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onExitTeacher: () => void;
}

type TeacherTab = 'monitor' | 'questions' | 'settings';

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  user,
  isAdminUser,
  authError,
  sessions,
  questions,
  settings,
  onSignIn,
  onSignInRedirect,
  onSeedDefaultQuestions,
  onSaveQuestion,
  onDeleteQuestion,
  onBulkImportQuestions,
  onSaveSettings,
  onUpdateSessionGrade,
  onDeleteSession,
  onExitTeacher,
}) => {
  const [activeTab, setActiveTab] = useState<TeacherTab>('monitor');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ExamSession['status']>('all');
  const [sectionFilter, setSectionFilter] = useState<'all' | QuestionSection>('all');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  // Student Inspection Modal
  const [inspectSession, setInspectSession] = useState<ExamSession | null>(null);
  const [editScore, setEditScore] = useState<string>('0');
  const [editNote, setEditNote] = useState<string>('');

  // Question Editor Modal
  const [editingQuestion, setEditingQuestion] = useState<Omit<
    Question,
    'createdAt' | 'updatedAt'
  > | null>(null);
  const [isNewQuestion, setIsNewQuestion] = useState(false);

  // Auto-Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');

  // Settings local form
  const [settingsForm, setSettingsForm] = useState<Omit<ExamSettings, 'updatedAt'>>({
    examTitle: settings.examTitle,
    subject: settings.subject,
    gradeLevel: settings.gradeLevel,
    durationMinutes: settings.durationMinutes,
    passingScore: settings.passingScore,
    maxViolations: settings.maxViolations,
    shuffleQuestions: settings.shuffleQuestions,
    isExamActive: settings.isExamActive,
    updatedBy: user?.uid || settings.updatedBy || 'teacher',
  });

  React.useEffect(() => {
    setSettingsForm({
      examTitle: settings.examTitle,
      subject: settings.subject,
      gradeLevel: settings.gradeLevel,
      durationMinutes: settings.durationMinutes,
      passingScore: settings.passingScore,
      maxViolations: settings.maxViolations,
      shuffleQuestions: settings.shuffleQuestions,
      isExamActive: settings.isExamActive,
      updatedBy: user?.uid || settings.updatedBy || 'teacher',
    });
  }, [settings, user]);

  // Monitor KPI calculations
  const monitorStats = useMemo(() => {
    const total = sessions.length;
    const active = sessions.filter((s) => s.status === 'in_progress').length;
    const completed = sessions.filter((s) => s.status !== 'in_progress').length;
    const flagged = sessions.filter((s) => s.violationCount > 0).length;
    const passedCount = sessions.filter((s) => s.status !== 'in_progress' && s.passed).length;
    const avgScore =
      completed > 0
        ? sessions
            .filter((s) => s.status !== 'in_progress')
            .reduce((acc, s) => acc + (Number(s.score) || 0), 0) / completed
        : 0;
    return { total, active, completed, flagged, passedCount, avgScore };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    return sessions
      .filter((s) => {
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          s.studentName.toLowerCase().includes(q) ||
          s.studentClass.toLowerCase().includes(q) ||
          s.absenNumber.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aTime = (a.updatedAt as { toMillis?: () => number })?.toMillis?.() || 0;
        const bTime = (b.updatedAt as { toMillis?: () => number })?.toMillis?.() || 0;
        return bTime - aTime;
      });
  }, [sessions, statusFilter, searchQuery]);

  const hasSectionB = useMemo(() => questions.some((q) => q.section === 'B'), [questions]);

  const filteredQuestions = useMemo(() => {
    return questions
      .filter((q) => {
        if (sectionFilter !== 'all' && q.section !== sectionFilter) return false;
        if (!searchQuery.trim()) return true;
        const term = searchQuery.toLowerCase();
        return (
          q.questionText.toLowerCase().includes(term) ||
          q.topic.toLowerCase().includes(term) ||
          q.bab.toLowerCase().includes(term) ||
          String(q.number).includes(term)
        );
      })
      .sort((a, b) => a.number - b.number);
  }, [questions, sectionFilter, searchQuery]);

  const handleExportCSV = () => {
    const header = [
      'Nama Siswa',
      'Kelas',
      'Absen',
      'Status',
      'Progres',
      'Pelanggaran',
      'Nilai Akhir',
      'Kelulusan',
      'Catatan Guru',
    ];
    const rows = sessions.map((s) => [
      `"${s.studentName.replace(/"/g, '""')}"`,
      `"${s.studentClass}"`,
      `"${s.absenNumber}"`,
      s.status,
      `${s.answeredCount}/${s.totalQuestions}`,
      `${s.violationCount}/${settings.maxViolations}`,
      s.score.toFixed(1),
      s.passed ? 'LULUS' : 'TIDAK LULUS',
      `"${(s.teacherNote || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Rekap_Nilai_PSAS_${settings.gradeLevel.replace(/\s+/g, '_')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openInspectModal = (sess: ExamSession) => {
    setInspectSession(sess);
    setEditScore(String(sess.score.toFixed(1)));
    setEditNote(sess.teacherNote || '');
  };

  const handleSaveInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectSession) return;
    const numericScore = Math.max(0, Math.min(100, Number(editScore) || 0));
    const passed = numericScore >= settings.passingScore;
    setBusyMessage('Menyimpan koreksi nilai...');
    try {
      await onUpdateSessionGrade(
        inspectSession.id,
        numericScore,
        passed,
        editNote.slice(0, BLUEPRINT_LIMITS.TEACHER_NOTE_MAX)
      );
      setInspectSession(null);
    } finally {
      setBusyMessage(null);
    }
  };

  const openNewQuestionModal = () => {
    const nextNum =
      questions.length > 0 ? Math.max(...questions.map((q) => q.number)) + 1 : 1;
    setIsNewQuestion(true);
    setEditingQuestion({
      id: `soal_${Date.now()}`,
      number: nextNum,
      section: 'A',
      bab: 'GDG-01 - Bab 1: Dasar-Dasar DKV & Nirmana',
      difficulty: 'Sedang',
      topic: 'Materi Tambahan DKV',
      questionText: '',
      options: ['A. ', 'B. ', 'C. ', 'D. ', 'E. '],
      correctAnswer: 'A',
      acceptedKeywords: ['A'],
      explanation: '',
      points: 2,
      active: true,
      createdBy: user?.uid || 'teacher',
    });
  };

  const handleSaveQuestionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    setBusyMessage('Menyimpan soal ke Firebase...');
    try {
      await onSaveQuestion(editingQuestion, isNewQuestion);
      setEditingQuestion(null);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportText(text);
  };

  const handleExecuteImport = async () => {
    const nextNumber =
      questions.length > 0 ? Math.max(...questions.map((q) => q.number)) + 1 : 1;
    const parsed = parseQuestionsFromDocumentText(
      importText,
      user?.uid || 'teacher',
      nextNumber
    );
    if (parsed.length === 0) return;
    setBusyMessage(`Mengimpor ${parsed.length} soal ke Firebase...`);
    try {
      await onBulkImportQuestions(parsed);
      setImportText('');
      setShowImportModal(false);
    } finally {
      setBusyMessage(null);
    }
  };

  const inspectSummary = useMemo(() => {
    if (!inspectSession) return null;
    return evaluateExam(questions, inspectSession.answers || {}, settings.passingScore);
  }, [inspectSession, questions, settings.passingScore]);

  return (
    <main className="max-w-[1360px] mx-auto px-6 py-8 space-y-8">
      {/* Teacher Header & Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-medium text-[#0F5C58]">
            Dashboard Pengawasan Guru · PIN Terverifikasi
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Panel Manajemen & Monitoring PSAS
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('monitor')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'monitor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Pemantauan Langsung
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'questions'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Bank Soal ({questions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Pengaturan
            </button>
          </div>

          <button
            type="button"
            onClick={onExitTeacher}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg cursor-pointer whitespace-nowrap"
          >
            Tutup Dashboard
          </button>
        </div>
      </div>

      {/* Auth Warning if not signed in as registered Teacher Google Account */}
      {!isAdminUser && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-900">
                <p className="font-semibold">
                  Sinkronisasi Firebase Guru Memerlukan Verifikasi Akun Guru
                </p>
                <p className="text-xs text-amber-800 mt-0.5">
                  {user
                    ? `Saat ini Anda masuk sebagai ${user.email}. Masuk dengan akun guru terdaftar (${BOOTSTRAPPED_TEACHER_EMAIL}) untuk membaca seluruh sesi siswa lintas perangkat dan menulis perubahan bank soal ke Firestore.`
                    : `Silakan masuk menggunakan akun Google guru (${BOOTSTRAPPED_TEACHER_EMAIL}) agar data pemantauan real-time dan manajemen soal tersinkron ke Firestore.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Verifikasi Google Guru
            </button>
          </div>

          {authError && (
            <div className="bg-white border border-amber-300 rounded-lg p-3 text-xs text-amber-950 space-y-2">
              <p className="font-medium text-red-700">{authError.message}</p>
              <div className="flex flex-wrap items-center gap-2">
                {authError.canTryNewTab && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 bg-amber-50 border border-amber-300 text-amber-900 font-semibold rounded hover:bg-amber-100 transition-colors"
                  >
                    Buka di Tab Baru
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void onSignInRedirect()}
                  className="px-2.5 py-1 bg-amber-50 border border-amber-300 text-amber-900 font-semibold rounded hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  Coba Login Redirect
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {busyMessage && (
        <div className="bg-[#0F5C58]/10 border border-[#0F5C58]/30 text-[#0F5C58] text-xs font-medium px-4 py-2.5 rounded-lg">
          {busyMessage}
        </div>
      )}

      {/* TAB 1: LIVE MONITORING */}
      {activeTab === 'monitor' && (
        <section className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Total Peserta</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {monitorStats.total}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Sedang Mengerjakan</p>
              <p className="font-mono text-2xl font-bold text-[#0F5C58] tabular-nums mt-1">
                {monitorStats.active}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Telah Selesai</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {monitorStats.completed}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Terdeteksi Pelanggaran</p>
              <p className="font-mono text-2xl font-bold text-red-700 tabular-nums mt-1">
                {monitorStats.flagged}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Rata-Rata Nilai</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {monitorStats.avgScore.toFixed(1)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Lulus KKM ({settings.passingScore})</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {monitorStats.passedCount}
              </p>
            </div>
          </div>

          {/* Search & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa, kelas, atau absen..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5C58]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ExamSession['status'])}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5C58]"
              >
                <option value="all">Semua Status</option>
                <option value="in_progress">Sedang Ujian</option>
                <option value="submitted">Selesai Normal</option>
                <option value="terminated_violation">Dihentikan (3x Pelanggaran)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={sessions.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Ekspor Rekap CSV
            </button>
          </div>

          {/* Real-Time Progress Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredSessions.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  Belum Ada Aktivitas Peserta Ujian
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Saat siswa mulai mengerjakan ujian, progres soal terjawab, jumlah pelanggaran,
                  dan nilai real-time akan langsung muncul di tabel ini.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Peserta</th>
                      <th className="py-3 px-4">Kelas / Absen</th>
                      <th className="py-3 px-4">Status Ujian</th>
                      <th className="py-3 px-4 text-right">Progres</th>
                      <th className="py-3 px-4 text-right">Pelanggaran</th>
                      <th className="py-3 px-4 text-right">Skor</th>
                      <th className="py-3 px-4">Kelulusan</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredSessions.map((sess) => {
                      const pct =
                        sess.totalQuestions > 0
                          ? Math.round((sess.answeredCount / sess.totalQuestions) * 100)
                          : 0;
                      return (
                        <tr key={sess.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{sess.studentName}</p>
                            <p className="text-xs text-slate-500">{sess.studentEmail}</p>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            <span>{sess.studentClass}</span>
                            <span className="text-slate-400"> · </span>
                            <span className="font-mono text-xs tabular-nums">
                              No. {sess.absenNumber}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {sess.status === 'in_progress' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C58]">
                                <Activity className="w-3.5 h-3.5" />
                                Sedang Mengerjakan
                              </span>
                            ) : sess.status === 'terminated_violation' ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                Dihentikan (3x)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Selesai
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-800">
                            {sess.answeredCount}/{sess.totalQuestions} ({pct}%)
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            <span
                              className={
                                sess.violationCount > 0
                                  ? 'font-bold text-red-700'
                                  : 'text-slate-600'
                              }
                            >
                              {sess.violationCount}/{settings.maxViolations}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                            {sess.score.toFixed(1)}
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            {sess.status === 'in_progress' ? (
                              <span className="text-slate-500">Proses</span>
                            ) : sess.passed ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                LULUS
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700">
                                <XCircle className="w-3.5 h-3.5" />
                                TIDAK LULUS
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openInspectModal(sess)}
                                className="px-2.5 py-1 text-xs font-medium text-[#0F5C58] border border-[#0F5C58]/30 rounded-md hover:bg-[#0F5C58]/5 cursor-pointer"
                              >
                                Detail
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteSession(sess.id)}
                                title="Reset sesi agar siswa dapat mengulang"
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: AUTOMATED QUESTION MANAGEMENT */}
      {activeTab === 'questions' && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nomor, topik, atau isi soal..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5C58]"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'A', ...(hasSectionB ? (['B'] as const) : []), 'C'] as const).map(
                  (sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setSectionFilter(sec)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        sectionFilter === sec
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {sec === 'all'
                        ? 'Semua'
                        : sec === 'A'
                          ? 'Bagian A (PG)'
                          : sec === 'B'
                            ? 'Bagian B (Isian)'
                            : hasSectionB
                              ? 'Bagian C (Essay)'
                              : 'Bagian B (Essay)'}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!isAdminUser}
                onClick={async () => {
                  setBusyMessage('Menyinkronkan 40 soal PSAS (35 PG + 5 Essay) ke Firestore...');
                  try {
                    await onSeedDefaultQuestions();
                  } finally {
                    setBusyMessage(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sinkronkan 40 Soal Dokumen
              </button>

              <button
                type="button"
                disabled={!isAdminUser}
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F5C58] bg-white border border-[#0F5C58] rounded-lg hover:bg-[#0F5C58]/5 disabled:opacity-40 cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
                Impor Otomatis
              </button>

              <button
                type="button"
                disabled={!isAdminUser}
                onClick={openNewQuestionModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Soal
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {filteredQuestions.map((q) => (
              <div
                key={q.id}
                className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/60"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      #{q.number}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#0F5C58]">
                      {q.section === 'A'
                        ? 'Bagian A (PG)'
                        : q.section === 'B'
                          ? 'Bagian B (Isian)'
                          : hasSectionB
                            ? 'Bagian C (Essay)'
                            : 'Bagian B (Essay)'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.bab}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.difficulty}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{q.points} Poin</span>
                    <span aria-hidden="true">·</span>
                    <span className={q.active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                      {q.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-900">{q.questionText}</p>
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold text-[#0F5C58]">Kunci:</span> {q.correctAnswer}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!isAdminUser}
                    onClick={() => {
                      setIsNewQuestion(false);
                      setEditingQuestion({
                        id: q.id,
                        number: q.number,
                        section: q.section,
                        bab: q.bab,
                        difficulty: q.difficulty,
                        topic: q.topic,
                        questionText: q.questionText,
                        options: q.options || [],
                        correctAnswer: q.correctAnswer,
                        acceptedKeywords: q.acceptedKeywords || [],
                        explanation: q.explanation,
                        points: q.points,
                        active: q.active,
                        createdBy: q.createdBy || user?.uid || 'teacher',
                      });
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={!isAdminUser}
                    onClick={() => void onDeleteQuestion(q.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40 rounded-lg cursor-pointer"
                    title="Hapus soal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: EXAM SETTINGS */}
      {activeTab === 'settings' && (
        <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Konfigurasi Pelaksanaan Ujian
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Perubahan langsung disinkronkan ke seluruh sesi peserta melalui Firebase.
            </p>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyMessage('Menyimpan pengaturan ujian...');
              try {
                await onSaveSettings({
                  ...settingsForm,
                  updatedBy: user?.uid || 'teacher',
                });
              } finally {
                setBusyMessage(null);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Judul Ujian
              </label>
              <input
                type="text"
                required
                value={settingsForm.examTitle}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, examTitle: e.target.value })
                }
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mata Pelajaran
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.subject}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, subject: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tingkat / Kelas
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.gradeLevel}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, gradeLevel: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Durasi (Menit)
                </label>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={settingsForm.durationMinutes}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      durationMinutes: Number(e.target.value) || 90,
                    })
                  }
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nilai KKM Lulus
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={settingsForm.passingScore}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      passingScore: Number(e.target.value) || 70,
                    })
                  }
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Maks. Pelanggaran
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={settingsForm.maxViolations}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      maxViolations: Number(e.target.value) || 3,
                    })
                  }
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.isExamActive}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, isExamActive: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0F5C58]"
                />
                <span>Portal ujian terbuka bagi siswa</span>
              </label>

              <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.shuffleQuestions}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, shuffleQuestions: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0F5C58]"
                />
                <span>Acak urutan soal per peserta secara otomatis</span>
              </label>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={!isAdminUser}
                className="px-6 py-2.5 bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Simpan Pengaturan ke Firebase
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Student Inspection Modal */}
      {inspectSession && inspectSummary && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {inspectSession.studentName} · {inspectSession.studentClass}
                </h2>
                <p className="text-xs text-slate-500">
                  Absen {inspectSession.absenNumber} · Pelanggaran: {inspectSession.violationCount}/
                  {settings.maxViolations}
                  {inspectSession.lastViolationReason
                    ? ` (${inspectSession.lastViolationReason})`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectSession(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              <form
                onSubmit={handleSaveInspection}
                className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end"
              >
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nilai Akhir (0-100)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={editScore}
                    onChange={(e) => setEditScore(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums bg-white"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Guru (Opsional)
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.TEACHER_NOTE_MAX}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Contoh: Jawaban essay sangat baik dan terstruktur."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={!isAdminUser}
                    className="w-full py-2 px-4 bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Simpan Koreksi
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  {hasSectionB
                    ? 'Ringkasan Jawaban Bagian B & C (Isian & Essay)'
                    : 'Ringkasan Jawaban Bagian B (Essay / Uraian)'}
                </h3>
                {inspectSummary.results
                  .filter((r) => r.question.section !== 'A')
                  .map((r) => (
                    <div
                      key={r.question.id}
                      className="border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex justify-between font-semibold text-slate-900">
                        <span>
                          Soal #{r.question.number} (
                          {r.question.section === 'B'
                            ? 'Isian Singkat'
                            : hasSectionB
                              ? 'Bagian C · Essay'
                              : 'Bagian B · Essay'}
                          )
                        </span>
                        <span className="font-mono tabular-nums text-[#0F5C58]">
                          {r.earnedPoints}/{r.maxPoints} poin
                        </span>
                      </div>
                      <p className="text-slate-600">{r.question.questionText}</p>
                      <p className="bg-slate-50 p-2 rounded border border-slate-100 text-slate-900">
                        <strong>Jawaban Siswa:</strong> {r.studentAnswer || '(Kosong)'}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Question Editor Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {isNewQuestion ? 'Tambah Soal Baru' : `Edit Soal #${editingQuestion.number}`}
              </h2>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuestionForm} className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={editingQuestion.number}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        number: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bagian</label>
                  <select
                    value={editingQuestion.section}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        section: e.target.value as QuestionSection,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="A">Pilihan Ganda (2 Poin)</option>
                    {(hasSectionB || editingQuestion.section === 'B') && (
                      <option value="B">Isian Singkat</option>
                    )}
                    <option value="C">Essay / Uraian (6 Poin)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kesulitan
                  </label>
                  <select
                    value={editingQuestion.difficulty}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        difficulty: e.target.value as QuestionDifficulty,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="Mudah">Mudah</option>
                    <option value="Sedang">Sedang</option>
                    <option value="Sulit">Sulit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Poin</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={editingQuestion.points}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        points: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bab / Modul</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.QUESTION_BAB_MAX}
                    value={editingQuestion.bab}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, bab: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Topik</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.QUESTION_TOPIC_MAX}
                    value={editingQuestion.topic}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, topic: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Teks Pertanyaan
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={BLUEPRINT_LIMITS.QUESTION_TEXT_MAX}
                  value={editingQuestion.questionText}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, questionText: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              {editingQuestion.section === 'A' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Pilihan Jawaban (A - E)
                  </label>
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={editingQuestion.options[idx] || ''}
                      onChange={(e) => {
                        const nextOpts = [...(editingQuestion.options || [])];
                        nextOpts[idx] = e.target.value;
                        setEditingQuestion({ ...editingQuestion, options: nextOpts });
                      }}
                      placeholder={`Opsi ${['A', 'B', 'C', 'D', 'E'][idx]}`}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kunci Jawaban Utama
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.CORRECT_ANSWER_MAX}
                    value={editingQuestion.correctAnswer}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, correctAnswer: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kata Kunci Penilaian Otomatis (pisahkan koma)
                  </label>
                  <input
                    type="text"
                    value={(editingQuestion.acceptedKeywords || []).join(', ')}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        acceptedKeywords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 20),
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pembahasan Lengkap
                </label>
                <textarea
                  rows={3}
                  maxLength={BLUEPRINT_LIMITS.EXPLANATION_MAX}
                  value={editingQuestion.explanation}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingQuestion.active}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, active: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#0F5C58]"
                />
                Soal aktif diujikan
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingQuestion(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0F5C58] hover:bg-[#0B4643] rounded-lg cursor-pointer"
                >
                  Simpan Soal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Auto-Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Impor Soal Otomatis dari Dokumen / Teks
                </h2>
                <p className="text-xs text-slate-500">
                  Unggah file .txt/.json atau tempel teks soal berformat standar untuk otomatis
                  diparsing ke bank soal Firebase.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <input
                type="file"
                accept=".txt,.md,.json"
                onChange={(e) => void handleFileImport(e)}
                className="block w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0F5C58]/10 file:text-[#0F5C58] hover:file:bg-[#0F5C58]/20 cursor-pointer"
              />
            </div>

            <textarea
              rows={9}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`Contoh format teks:\n1. Apa kepanjangan dari RGB?\nA. Red Green Blue\nB. Red Gold Black\nKunci: A\nPembahasan: RGB adalah model warna cahaya layar digital.`}
              className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-xs font-mono"
            />

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Terdeteksi:{' '}
                <strong className="text-slate-900">
                  {parseQuestionsFromDocumentText(importText, 'preview').length} soal
                </strong>
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={parseQuestionsFromDocumentText(importText, 'preview').length === 0}
                  onClick={() => void handleExecuteImport()}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0F5C58] hover:bg-[#0B4643] disabled:bg-slate-300 rounded-lg cursor-pointer"
                >
                  Proses & Simpan ke Firebase
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
