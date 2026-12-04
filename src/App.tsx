/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  formatAuthError,
  getRedirectResult,
  googleProvider,
  handleFirestoreError,
  signInWithRedirect,
} from './firebase';
import {
  AppView,
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_TEACHER_EMAIL,
  ExamSession,
  ExamSettings,
  Question,
} from './types/exam';
import { DEFAULT_EXAM_SETTINGS, INITIAL_DKV_QUESTIONS } from './data/dkvQuestions';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { PortalHome } from './components/PortalHome';
import { ExamRoom } from './components/ExamRoom';
import { ExamResultView } from './components/ExamResultView';
import { TeacherPinModal } from './components/TeacherPinModal';
import { TeacherDashboard } from './components/TeacherDashboard';

const FALLBACK_QUESTIONS: Question[] = INITIAL_DKV_QUESTIONS.map((q) => ({ ...q }));
const LOCAL_SESSIONS_KEY = 'psas_hidayatullah_local_sessions_v1';
const LOCAL_CHANNEL_NAME = 'psas_hidayatullah_sync';

function readLocalSessions(): ExamSession[] {
  try {
    const raw = localStorage.getItem(LOCAL_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSession(session: ExamSession): void {
  try {
    const existing = readLocalSessions().filter((s) => s.id !== session.id);
    localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify([session, ...existing]));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(LOCAL_CHANNEL_NAME);
      ch.postMessage({ type: 'sessions_updated' });
      ch.close();
    }
  } catch {
    // Ignore storage quota issues
  }
}

function deleteLocalSession(sessionId: string): void {
  try {
    const next = readLocalSessions().filter((s) => s.id !== sessionId);
    localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(next));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(LOCAL_CHANNEL_NAME);
      ch.postMessage({ type: 'sessions_updated' });
      ch.close();
    }
  } catch {
    // Ignore
  }
}

function MainApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<{
    code: string;
    message: string;
    canTryNewTab: boolean;
  } | null>(null);
  const [isAdminUser, setIsAdminUser] = useState(false);

  const [view, setView] = useState<AppView>('portal');
  const [showPinModal, setShowPinModal] = useState(false);
  const [teacherUnlocked, setTeacherUnlocked] = useState(false);

  const [settings, setSettings] = useState<ExamSettings>({ ...DEFAULT_EXAM_SETTINGS });
  const [questions, setQuestions] = useState<Question[]>(FALLBACK_QUESTIONS);
  const [studentSession, setStudentSession] = useState<ExamSession | null>(null);
  const [allSessions, setAllSessions] = useState<ExamSession[]>([]);
  const [localSessions, setLocalSessions] = useState<ExamSession[]>(() => readLocalSessions());
  const [startingExam, setStartingExam] = useState(false);
  const [hasAutoSeeded, setHasAutoSeeded] = useState(false);

  // Sync local fallback sessions across tabs in real time
  useEffect(() => {
    const refresh = () => setLocalSessions(readLocalSessions());
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_SESSIONS_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(LOCAL_CHANNEL_NAME);
      channel.onmessage = () => refresh();
    }
    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, []);

  // 1. Auth State Listener + Redirect Result Check
  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      if (error) {
        setAuthError(formatAuthError(error));
      }
    });

    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setAuthError(null);
      }
      if (currentUser && currentUser.emailVerified) {
        if (currentUser.email === BOOTSTRAPPED_TEACHER_EMAIL) {
          setIsAdminUser(true);
        } else {
          try {
            const adminDoc = await getDoc(doc(db, 'admins', currentUser.uid));
            setIsAdminUser(adminDoc.exists());
          } catch {
            setIsAdminUser(false);
          }
        }
      } else {
        setIsAdminUser(false);
        setAllSessions([]);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const handleSignIn = useCallback(async (): Promise<User | null> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      setAuthError(null);
      return result.user;
    } catch (error) {
      console.error('Google Sign-In error:', error);
      setAuthError(formatAuthError(error));
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignInRedirect = useCallback(async (): Promise<void> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      console.error('Google Redirect Sign-In error:', error);
      setAuthError(formatAuthError(error));
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setTeacherUnlocked(false);
    setView('portal');
  }, []);

  // 2. Seed helper for default 40 DKV questions (35 PG + 5 Essay) & global settings
  const seedDefaultQuestionsToFirestore = useCallback(
    async (uid: string) => {
      try {
        const existingSnap = await getDocs(collection(db, 'questions'));
        const existingIds = new Set(existingSnap.docs.map((d) => d.id));
        const targetIds = new Set(INITIAL_DKV_QUESTIONS.map((q) => q.id));

        const batch = writeBatch(db);
        // Remove any stale questions not in the 35 PG + 5 Essay bank (e.g., soal_41..soal_45)
        for (const existingDoc of existingSnap.docs) {
          if (!targetIds.has(existingDoc.id)) {
            batch.delete(existingDoc.ref);
          }
        }

        for (const item of INITIAL_DKV_QUESTIONS) {
          const qRef = doc(db, 'questions', item.id);
          const mutableFields = {
            number: item.number,
            section: item.section,
            bab: item.bab.slice(0, BLUEPRINT_LIMITS.QUESTION_BAB_MAX),
            difficulty: item.difficulty,
            topic: item.topic.slice(0, BLUEPRINT_LIMITS.QUESTION_TOPIC_MAX),
            questionText: item.questionText.slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
            options: item.options.slice(0, 5),
            correctAnswer: item.correctAnswer.slice(0, BLUEPRINT_LIMITS.CORRECT_ANSWER_MAX),
            acceptedKeywords: item.acceptedKeywords.slice(0, 20),
            explanation: item.explanation.slice(0, BLUEPRINT_LIMITS.EXPLANATION_MAX),
            points: item.points,
            active: item.active,
            updatedAt: serverTimestamp(),
          };
          if (existingIds.has(item.id)) {
            batch.update(qRef, mutableFields);
          } else {
            batch.set(qRef, {
              ...mutableFields,
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          }
        }
        const settingsRef = doc(db, 'examSettings', 'global');
        batch.set(settingsRef, {
          ...DEFAULT_EXAM_SETTINGS,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'questions');
      }
    },
    []
  );

  // 3. Subscribe to examSettings/global when authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const settingsPath = 'examSettings/global';
    const unsub = onSnapshot(
      doc(db, 'examSettings', 'global'),
      (snap) => {
        if (snap.exists()) {
          setSettings(snap.data() as ExamSettings);
        } else if (isAdminUser) {
          void setDoc(doc(db, 'examSettings', 'global'), {
            ...DEFAULT_EXAM_SETTINGS,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.WRITE, settingsPath));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, settingsPath)
    );
    return () => unsub();
  }, [authReady, user, isAdminUser]);

  // 4. Subscribe to questions collection (admin sees all, student queries active == true)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setQuestions(FALLBACK_QUESTIONS);
      return;
    }

    const qRef = isAdminUser
      ? collection(db, 'questions')
      : query(collection(db, 'questions'), where('active', '==', true));

    const unsub = onSnapshot(
      qRef,
      (snapshot) => {
        if (snapshot.empty) {
          if (isAdminUser && !hasAutoSeeded) {
            setHasAutoSeeded(true);
            void seedDefaultQuestionsToFirestore(user.uid);
          } else {
            setQuestions(FALLBACK_QUESTIONS);
          }
          return;
        }
        const hasLegacyQuestions =
          snapshot.docs.some((d) => d.id === 'soal_41' || d.id === 'soal_45') ||
          snapshot.docs.some((d) => (d.data() as Question).section === 'B');
        if (isAdminUser && !hasAutoSeeded && hasLegacyQuestions) {
          setHasAutoSeeded(true);
          void seedDefaultQuestionsToFirestore(user.uid);
        }
        const loaded: Question[] = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<Question, 'id'>),
          id: d.id,
        }));
        loaded.sort((a, b) => a.number - b.number);
        setQuestions(loaded);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'questions')
    );

    return () => unsub();
  }, [authReady, user, isAdminUser, hasAutoSeeded, seedDefaultQuestionsToFirestore]);

  // 5. Subscribe to student's own exam session
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const qSessions = query(
      collection(db, 'examSessions'),
      where('studentUid', '==', user.uid)
    );

    const unsub = onSnapshot(
      qSessions,
      (snapshot) => {
        if (snapshot.empty) {
          setStudentSession(null);
          return;
        }
        const sessionsList = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<ExamSession, 'id'>),
          id: d.id,
        }));
        sessionsList.sort((a, b) => {
          const aMs = (a.updatedAt as { toMillis?: () => number })?.toMillis?.() || 0;
          const bMs = (b.updatedAt as { toMillis?: () => number })?.toMillis?.() || 0;
          return bMs - aMs;
        });
        setStudentSession(sessionsList[0]);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'examSessions')
    );

    return () => unsub();
  }, [authReady, user]);

  // 6. Subscribe to all student sessions when Teacher Dashboard is open & admin verified
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !isAdminUser || !teacherUnlocked) {
      return;
    }

    const unsub = onSnapshot(
      collection(db, 'examSessions'),
      (snapshot) => {
        const list: ExamSession[] = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<ExamSession, 'id'>),
          id: d.id,
        }));
        setAllSessions(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'examSessions')
    );

    return () => unsub();
  }, [authReady, user, isAdminUser, teacherUnlocked]);

  // Student Actions (supports Firestore when signed in, or Local Mode fallback if Google login unavailable)
  const handleStartExam = async (
    studentName: string,
    studentClass: string,
    absenNumber: string,
    allowLocalFallback = false
  ) => {
    const activeUser = auth.currentUser;
    if (!activeUser && !allowLocalFallback) return;

    setStartingExam(true);
    try {
      const activeQuestions = questions.filter((q) => q.active !== false);
      const maxScore = activeQuestions.reduce((acc, q) => acc + Number(q.points || 0), 0) || 100;

      if (activeUser && activeUser.emailVerified) {
        const sessionId = `sess_${activeUser.uid}_${Date.now()}`;
        const sessionPayload = {
          studentUid: activeUser.uid,
          studentEmail: (activeUser.email || '').slice(0, 200),
          studentName: studentName.slice(0, BLUEPRINT_LIMITS.STUDENT_NAME_MAX),
          studentClass: studentClass.slice(0, BLUEPRINT_LIMITS.STUDENT_CLASS_MAX),
          absenNumber: absenNumber.slice(0, BLUEPRINT_LIMITS.ABSEN_MAX),
          status: 'in_progress' as const,
          answeredCount: 0,
          totalQuestions: activeQuestions.length || 40,
          currentQuestionIndex: 0,
          violationCount: 0,
          lastViolationReason: '',
          answers: {},
          score: 0,
          maxScore: Math.min(100, Math.max(1, maxScore)),
          passed: false,
          passingScore: settings.passingScore,
          teacherNote: '',
          startedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        await setDoc(doc(db, 'examSessions', sessionId), sessionPayload);
        setStudentSession({ ...sessionPayload, id: sessionId });
      } else {
        const localId = `local_${Date.now()}`;
        const localSession: ExamSession = {
          id: localId,
          studentUid: 'local_student',
          studentEmail: 'mode-lokal@smkih-marisa.sch.id',
          studentName: studentName.slice(0, BLUEPRINT_LIMITS.STUDENT_NAME_MAX),
          studentClass: studentClass.slice(0, BLUEPRINT_LIMITS.STUDENT_CLASS_MAX),
          absenNumber: absenNumber.slice(0, BLUEPRINT_LIMITS.ABSEN_MAX),
          status: 'in_progress',
          answeredCount: 0,
          totalQuestions: activeQuestions.length || 40,
          currentQuestionIndex: 0,
          violationCount: 0,
          lastViolationReason: '',
          answers: {},
          score: 0,
          maxScore: Math.min(100, Math.max(1, maxScore)),
          passed: false,
          passingScore: settings.passingScore,
          teacherNote: '',
          startedAt: { toMillis: () => Date.now() },
          updatedAt: { toMillis: () => Date.now() },
        };
        writeLocalSession(localSession);
        setLocalSessions(readLocalSessions());
        setStudentSession(localSession);
      }
      setView('exam');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examSessions');
    } finally {
      setStartingExam(false);
    }
  };

  const handleSyncExamProgress = useCallback(
    async (payload: {
      answers: Record<string, string>;
      answeredCount: number;
      currentQuestionIndex: number;
      violationCount: number;
      lastViolationReason: string;
      score: number;
      passed: boolean;
    }) => {
      if (!studentSession) return;
      if (studentSession.id.startsWith('local_')) {
        const updatedLocal: ExamSession = {
          ...studentSession,
          answers: payload.answers,
          answeredCount: payload.answeredCount,
          currentQuestionIndex: payload.currentQuestionIndex,
          violationCount: payload.violationCount,
          lastViolationReason: payload.lastViolationReason.slice(
            0,
            BLUEPRINT_LIMITS.VIOLATION_REASON_MAX
          ),
          score: Math.max(0, Math.min(100, payload.score)),
          passed: payload.passed,
          updatedAt: { toMillis: () => Date.now() },
        };
        writeLocalSession(updatedLocal);
        setLocalSessions(readLocalSessions());
        setStudentSession(updatedLocal);
        return;
      }

      const path = `examSessions/${studentSession.id}`;
      try {
        await updateDoc(doc(db, 'examSessions', studentSession.id), {
          answers: payload.answers,
          answeredCount: payload.answeredCount,
          currentQuestionIndex: payload.currentQuestionIndex,
          violationCount: payload.violationCount,
          lastViolationReason: payload.lastViolationReason.slice(
            0,
            BLUEPRINT_LIMITS.VIOLATION_REASON_MAX
          ),
          score: Math.max(0, Math.min(100, payload.score)),
          passed: payload.passed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [studentSession]
  );

  const handleFinishExam = useCallback(
    async (payload: {
      status: 'submitted' | 'terminated_violation';
      answers: Record<string, string>;
      answeredCount: number;
      currentQuestionIndex: number;
      violationCount: number;
      lastViolationReason: string;
      score: number;
      passed: boolean;
    }) => {
      if (!studentSession) return;
      if (studentSession.id.startsWith('local_')) {
        const finishedLocal: ExamSession = {
          ...studentSession,
          status: payload.status,
          answers: payload.answers,
          answeredCount: payload.answeredCount,
          currentQuestionIndex: payload.currentQuestionIndex,
          violationCount: payload.violationCount,
          lastViolationReason: payload.lastViolationReason.slice(
            0,
            BLUEPRINT_LIMITS.VIOLATION_REASON_MAX
          ),
          score: Math.max(0, Math.min(100, payload.score)),
          passed: payload.passed,
          updatedAt: { toMillis: () => Date.now() },
        };
        writeLocalSession(finishedLocal);
        setLocalSessions(readLocalSessions());
        setStudentSession(finishedLocal);
        setView('result');
        return;
      }

      const path = `examSessions/${studentSession.id}`;
      try {
        await updateDoc(doc(db, 'examSessions', studentSession.id), {
          status: payload.status,
          answers: payload.answers,
          answeredCount: payload.answeredCount,
          currentQuestionIndex: payload.currentQuestionIndex,
          violationCount: payload.violationCount,
          lastViolationReason: payload.lastViolationReason.slice(
            0,
            BLUEPRINT_LIMITS.VIOLATION_REASON_MAX
          ),
          score: Math.max(0, Math.min(100, payload.score)),
          passed: payload.passed,
          updatedAt: serverTimestamp(),
        });
        setStudentSession((prev) =>
          prev
            ? {
                ...prev,
                status: payload.status,
                answers: payload.answers,
                answeredCount: payload.answeredCount,
                currentQuestionIndex: payload.currentQuestionIndex,
                violationCount: payload.violationCount,
                lastViolationReason: payload.lastViolationReason,
                score: payload.score,
                passed: payload.passed,
              }
            : null
        );
        setView('result');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [studentSession]
  );

  // Teacher Actions
  const handleSaveQuestion = async (
    q: Omit<Question, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ) => {
    const uid = auth.currentUser?.uid || q.createdBy;
    const path = `questions/${q.id}`;
    try {
      if (isNew) {
        await setDoc(doc(db, 'questions', q.id), {
          number: q.number,
          section: q.section,
          bab: q.bab.slice(0, BLUEPRINT_LIMITS.QUESTION_BAB_MAX),
          difficulty: q.difficulty,
          topic: q.topic.slice(0, BLUEPRINT_LIMITS.QUESTION_TOPIC_MAX),
          questionText: q.questionText.slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
          options: (q.options || []).slice(0, 5),
          correctAnswer: q.correctAnswer.slice(0, BLUEPRINT_LIMITS.CORRECT_ANSWER_MAX),
          acceptedKeywords: (q.acceptedKeywords || []).slice(0, 20),
          explanation: q.explanation.slice(0, BLUEPRINT_LIMITS.EXPLANATION_MAX),
          points: q.points,
          active: q.active,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'questions', q.id), {
          number: q.number,
          section: q.section,
          bab: q.bab.slice(0, BLUEPRINT_LIMITS.QUESTION_BAB_MAX),
          difficulty: q.difficulty,
          topic: q.topic.slice(0, BLUEPRINT_LIMITS.QUESTION_TOPIC_MAX),
          questionText: q.questionText.slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
          options: (q.options || []).slice(0, 5),
          correctAnswer: q.correctAnswer.slice(0, BLUEPRINT_LIMITS.CORRECT_ANSWER_MAX),
          acceptedKeywords: (q.acceptedKeywords || []).slice(0, 20),
          explanation: q.explanation.slice(0, BLUEPRINT_LIMITS.EXPLANATION_MAX),
          points: q.points,
          active: q.active,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      await deleteDoc(doc(db, 'questions', questionId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `questions/${questionId}`);
    }
  };

  const handleBulkImportQuestions = async (
    list: Omit<Question, 'createdAt' | 'updatedAt'>[]
  ) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      const existingSnap = await getDocs(collection(db, 'questions'));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);
      for (const q of list) {
        const qRef = doc(db, 'questions', q.id);
        const mutableFields = {
          number: q.number,
          section: q.section,
          bab: q.bab.slice(0, BLUEPRINT_LIMITS.QUESTION_BAB_MAX),
          difficulty: q.difficulty,
          topic: q.topic.slice(0, BLUEPRINT_LIMITS.QUESTION_TOPIC_MAX),
          questionText: q.questionText.slice(0, BLUEPRINT_LIMITS.QUESTION_TEXT_MAX),
          options: (q.options || []).slice(0, 5),
          correctAnswer: q.correctAnswer.slice(0, BLUEPRINT_LIMITS.CORRECT_ANSWER_MAX),
          acceptedKeywords: (q.acceptedKeywords || []).slice(0, 20),
          explanation: q.explanation.slice(0, BLUEPRINT_LIMITS.EXPLANATION_MAX),
          points: q.points,
          active: q.active,
          updatedAt: serverTimestamp(),
        };
        if (existingIds.has(q.id)) {
          batch.update(qRef, mutableFields);
        } else {
          batch.set(qRef, {
            ...mutableFields,
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'questions');
    }
  };

  const handleSaveSettings = async (nextSettings: Omit<ExamSettings, 'updatedAt'>) => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      await setDoc(doc(db, 'examSettings', 'global'), {
        ...nextSettings,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'examSettings/global');
    }
  };

  const handleUpdateSessionGrade = async (
    sessionId: string,
    score: number,
    passed: boolean,
    teacherNote: string
  ) => {
    if (sessionId.startsWith('local_')) {
      const target = readLocalSessions().find((s) => s.id === sessionId);
      if (target) {
        writeLocalSession({
          ...target,
          score,
          passed,
          teacherNote: teacherNote.slice(0, BLUEPRINT_LIMITS.TEACHER_NOTE_MAX),
          updatedAt: { toMillis: () => Date.now() },
        });
        setLocalSessions(readLocalSessions());
      }
      return;
    }
    try {
      await updateDoc(doc(db, 'examSessions', sessionId), {
        score,
        passed,
        teacherNote: teacherNote.slice(0, BLUEPRINT_LIMITS.TEACHER_NOTE_MAX),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examSessions/${sessionId}`);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (sessionId.startsWith('local_')) {
      deleteLocalSession(sessionId);
      setLocalSessions(readLocalSessions());
      if (studentSession?.id === sessionId) setStudentSession(null);
      return;
    }
    try {
      await deleteDoc(doc(db, 'examSessions', sessionId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `examSessions/${sessionId}`);
    }
  };

  const handleOpenTeacherPin = () => {
    if (teacherUnlocked) {
      setView('teacher');
    } else {
      setShowPinModal(true);
    }
  };

  const combinedTeacherSessions = React.useMemo(() => {
    const map = new Map<string, ExamSession>();
    for (const s of localSessions) map.set(s.id, s);
    for (const s of allSessions) map.set(s.id, s);
    return Array.from(map.values());
  }, [allSessions, localSessions]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      {view !== 'exam' && (
        <Header
          currentView={view}
          user={user}
          hasCompletedSession={Boolean(studentSession && studentSession.status !== 'in_progress')}
          onNavigate={setView}
          onScrollToRules={() => {
            document.getElementById('tata-tertib')?.scrollIntoView({ behavior: 'smooth' });
          }}
          onOpenTeacherPin={handleOpenTeacherPin}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
        />
      )}

      <div className="flex-1">
        {view === 'portal' && (
          <PortalHome
            user={user}
            settings={settings}
            questions={questions}
            existingSession={studentSession}
            authLoading={authLoading}
            authError={authError}
            startingExam={startingExam}
            onSignIn={handleSignIn}
            onSignInRedirect={handleSignInRedirect}
            onClearAuthError={() => setAuthError(null)}
            onStartExam={handleStartExam}
            onResumeExam={() => setView('exam')}
            onViewResult={() => setView('result')}
            onOpenTeacherPin={handleOpenTeacherPin}
          />
        )}

        {view === 'exam' && studentSession && (
          <ExamRoom
            session={studentSession}
            settings={settings}
            questions={questions}
            onSyncProgress={handleSyncExamProgress}
            onFinishExam={handleFinishExam}
          />
        )}

        {view === 'result' && studentSession && (
          <ExamResultView
            session={studentSession}
            settings={settings}
            questions={questions}
            onBackToPortal={() => setView('portal')}
          />
        )}

        {view === 'teacher' && teacherUnlocked && (
          <TeacherDashboard
            user={user}
            isAdminUser={isAdminUser}
            authError={authError}
            sessions={combinedTeacherSessions}
            questions={questions}
            settings={settings}
            onSignIn={handleSignIn}
            onSignInRedirect={handleSignInRedirect}
            onSeedDefaultQuestions={() =>
              user ? seedDefaultQuestionsToFirestore(user.uid) : Promise.resolve()
            }
            onSaveQuestion={handleSaveQuestion}
            onDeleteQuestion={handleDeleteQuestion}
            onBulkImportQuestions={handleBulkImportQuestions}
            onSaveSettings={handleSaveSettings}
            onUpdateSessionGrade={handleUpdateSessionGrade}
            onDeleteSession={handleDeleteSession}
            onExitTeacher={() => setView('portal')}
          />
        )}
      </div>

      {view !== 'exam' && (
        <footer className="no-print border-t border-slate-200 bg-white py-6 mt-12">
          <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>SMK Integral Hidayatullah Marisa · Sistem Ujian PSAS Berbasis Web</span>
            <span>Sinkronisasi Real-Time Firebase · Kurikulum Desain Komunikasi Visual</span>
          </div>
        </footer>
      )}

      <TeacherPinModal
        isOpen={showPinModal}
        onClose={() => setShowPinModal(false)}
        onSuccess={() => {
          setTeacherUnlocked(true);
          setShowPinModal(false);
          setView('teacher');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
