import {
  GradedQuestionResult,
  GradingSummary,
  Question,
  QuestionDifficulty,
  QuestionSection,
} from '../types/exam';

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function gradeQuestion(question: Question, rawAnswer: string | undefined): GradedQuestionResult {
  const studentAnswer = (rawAnswer || '').trim();
  const maxPoints = Number(question.points) || 0;

  if (!studentAnswer) {
    return {
      question,
      studentAnswer: '',
      earnedPoints: 0,
      maxPoints,
      isCorrect: false,
      isPartial: false,
      feedback: 'Belum dijawab.',
    };
  }

  if (question.section === 'A') {
    const normalizedChoice = studentAnswer.charAt(0).toUpperCase();
    const expected = question.correctAnswer.trim().charAt(0).toUpperCase();
    const isCorrect = normalizedChoice === expected;
    return {
      question,
      studentAnswer: normalizedChoice,
      earnedPoints: isCorrect ? maxPoints : 0,
      maxPoints,
      isCorrect,
      isPartial: false,
      feedback: isCorrect ? 'Jawaban pilihan ganda tepat.' : `Kunci jawaban yang tepat adalah ${expected}.`,
    };
  }

  if (question.section === 'B') {
    const normAns = normalizeText(studentAnswer);
    const keywords = (question.acceptedKeywords.length > 0
      ? question.acceptedKeywords
      : [question.correctAnswer]
    ).map(normalizeText);

    const matched = keywords.some((kw) => {
      if (!kw) return false;
      return normAns === kw || normAns.includes(kw) || (normAns.length >= 3 && kw.includes(normAns));
    });

    return {
      question,
      studentAnswer,
      earnedPoints: matched ? maxPoints : 0,
      maxPoints,
      isCorrect: matched,
      isPartial: false,
      feedback: matched
        ? 'Jawaban isian singkat sesuai kata kunci.'
        : `Jawaban belum sesuai kata kunci utama (${question.correctAnswer}).`,
    };
  }

  // Section C: Essay automated rubric keyword coverage
  const normEssay = normalizeText(studentAnswer);
  const wordsCount = normEssay.split(' ').filter(Boolean).length;
  const keywords = (question.acceptedKeywords || []).map(normalizeText).filter(Boolean);

  if (keywords.length === 0) {
    const earned = wordsCount >= 12 ? maxPoints : Math.round((wordsCount / 12) * maxPoints);
    return {
      question,
      studentAnswer,
      earnedPoints: earned,
      maxPoints,
      isCorrect: earned >= maxPoints * 0.75,
      isPartial: earned > 0 && earned < maxPoints,
      feedback: `Penilaian otomatis berdasarkan kelengkapan uraian (${earned}/${maxPoints} poin).`,
    };
  }

  const matchedKeywords = keywords.filter((kw) => normEssay.includes(kw));
  // Require ~45% of rubric keywords + reasonable explanation length for full essay score
  const targetMatches = Math.max(3, Math.ceil(keywords.length * 0.45));
  const keywordRatio = Math.min(1, matchedKeywords.length / targetMatches);
  const lengthFactor = wordsCount >= 18 ? 1 : wordsCount >= 8 ? 0.75 : 0.4;
  const rawEarned = Math.round(maxPoints * keywordRatio * lengthFactor * 2) / 2;
  const earnedPoints = Math.min(maxPoints, Math.max(0, rawEarned));

  return {
    question,
    studentAnswer,
    earnedPoints,
    maxPoints,
    isCorrect: earnedPoints >= maxPoints * 0.75,
    isPartial: earnedPoints > 0 && earnedPoints < maxPoints * 0.75,
    feedback:
      matchedKeywords.length > 0
        ? `Mencakup ${matchedKeywords.length} konsep rubrik utama (${earnedPoints}/${maxPoints} poin).`
        : 'Konsep kunci rubrik belum terdeteksi dalam uraian jawaban.',
  };
}

export function evaluateExam(
  questions: Question[],
  answers: Record<string, string>,
  passingScore: number
): GradingSummary {
  const activeQuestions = questions
    .filter((q) => q.active !== false)
    .sort((a, b) => a.number - b.number);

  const results = activeQuestions.map((q) => gradeQuestion(q, answers[q.id]));

  const sectionA = { earned: 0, max: 0, correctCount: 0, totalCount: 0 };
  const sectionB = { earned: 0, max: 0, correctCount: 0, totalCount: 0 };
  const sectionC = { earned: 0, max: 0, correctCount: 0, totalCount: 0 };

  let totalScore = 0;
  let maxScore = 0;

  for (const res of results) {
    totalScore += res.earnedPoints;
    maxScore += res.maxPoints;
    const target =
      res.question.section === 'A'
        ? sectionA
        : res.question.section === 'B'
          ? sectionB
          : sectionC;
    target.earned += res.earnedPoints;
    target.max += res.maxPoints;
    target.totalCount += 1;
    if (res.isCorrect) target.correctCount += 1;
  }

  const normalizedPercentage =
    maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;

  return {
    totalScore: Math.round(totalScore * 10) / 10,
    maxScore,
    percentage: normalizedPercentage,
    passed: normalizedPercentage >= passingScore,
    passingScore,
    sectionA,
    sectionB,
    sectionC,
    results,
  };
}

/**
 * Smart automated parser to convert pasted document text or JSON into Question items
 */
export function parseQuestionsFromDocumentText(
  rawText: string,
  createdBy: string,
  startingNumber = 1
): Omit<Question, 'createdAt' | 'updatedAt'>[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // 1. Check JSON array format
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list
        .filter((item) => item && item.questionText)
        .map((item, idx) => {
          const section: QuestionSection =
            item.section === 'B' || item.section === 'C' ? item.section : 'A';
          const difficulty: QuestionDifficulty =
            item.difficulty === 'Sulit' || item.difficulty === 'Sedang'
              ? item.difficulty
              : 'Mudah';
          const num = Number(item.number) || startingNumber + idx;
          return {
            id: `soal_imp_${Date.now()}_${num}`,
            number: num,
            section,
            bab: String(item.bab || 'Materi Impor Dokumen').slice(0, 160),
            difficulty,
            topic: String(item.topic || 'Evaluasi Materi DKV').slice(0, 200),
            questionText: String(item.questionText).slice(0, 1500),
            options: Array.isArray(item.options) ? item.options.slice(0, 5).map(String) : [],
            correctAnswer: String(item.correctAnswer || (section === 'A' ? 'A' : '')).slice(0, 500),
            acceptedKeywords: Array.isArray(item.acceptedKeywords)
              ? item.acceptedKeywords.slice(0, 20).map(String)
              : item.correctAnswer
                ? [String(item.correctAnswer).toLowerCase()]
                : [],
            explanation: String(
              item.explanation || 'Pembahasan otomatis berdasarkan kunci materi.'
            ).slice(0, 2000),
            points: Number(item.points) || (section === 'A' ? 1 : section === 'B' ? 2 : 10),
            active: true,
            createdBy,
          };
        });
    } catch {
      // Fall through to plain text parser
    }
  }

  // 2. Parse structured Indonesian exam text blocks (e.g., "1. Pertanyaan ... A. ... Kunci: A")
  const blocks = trimmed.split(/(?=(?:^|\n)\s*(?:Soal\s*#?\d+|\d{1,3}\.\s+))/gi).filter(Boolean);
  const results: Omit<Question, 'createdAt' | 'updatedAt'>[] = [];
  let numCounter = startingNumber;

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let bab = 'Bank Soal Otomatis';
    let difficulty: QuestionDifficulty = 'Sedang';
    let topic = 'Materi DKV Kelas X';
    const options: string[] = [];
    let correctAnswer = '';
    let explanation = '';
    const questionLines: string[] = [];

    for (const line of lines) {
      if (/^Soal\s*#?\d+/i.test(line)) {
        const parts = line.split('|').map((p) => p.trim());
        if (parts[1]) bab = parts[1].slice(0, 160);
        if (parts[2]?.toLowerCase().includes('mudah')) difficulty = 'Mudah';
        else if (parts[2]?.toLowerCase().includes('sulit')) difficulty = 'Sulit';
        continue;
      }
      if (/^Materi:/i.test(line)) {
        topic = line.replace(/^Materi:\s*/i, '').slice(0, 200);
        continue;
      }
      if (/^[A-E]\.\s+/.test(line)) {
        options.push(line);
        continue;
      }
      if (/^(Kunci|Jawaban)\s*:/i.test(line)) {
        correctAnswer = line.replace(/^(Kunci|Jawaban)\s*:\s*/i, '').trim();
        continue;
      }
      if (/^Pembahasan\s*:/i.test(line)) {
        explanation = line.replace(/^Pembahasan\s*:\s*/i, '').trim();
        continue;
      }
      questionLines.push(line.replace(/^\d{1,3}\.\s*/, ''));
    }

    const questionText = questionLines.join(' ').trim();
    if (!questionText) continue;

    const section: QuestionSection =
      options.length >= 2 ? 'A' : questionText.includes('....') ? 'B' : 'C';

    const finalKey = correctAnswer || (section === 'A' ? 'A' : 'Sesuai rubrik materi');
    results.push({
      id: `soal_doc_${Date.now()}_${numCounter}`,
      number: numCounter,
      section,
      bab,
      difficulty,
      topic,
      questionText: questionText.slice(0, 1500),
      options: section === 'A' ? options.slice(0, 5) : [],
      correctAnswer: finalKey.slice(0, 500),
      acceptedKeywords: finalKey
        .toLowerCase()
        .split(/[\s,;/]+/)
        .filter((w) => w.length >= 2)
        .slice(0, 15),
      explanation: (
        explanation || `Kunci acuan: ${finalKey}. Mengacu pada topik ${topic}.`
      ).slice(0, 2000),
      points: section === 'A' ? 1 : section === 'B' ? 2 : 10,
      active: true,
      createdBy,
    });
    numCounter += 1;
  }

  return results;
}
