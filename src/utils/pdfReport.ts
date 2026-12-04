import { jsPDF } from 'jspdf';
import {
  ExamSession,
  ExamSettings,
  GradingSummary,
  SCHOOL_LOGO_URL,
  SMK_BADGE_URL,
} from '../types/exam';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateStudentResultPDF(
  session: ExamSession,
  summary: GradingSummary,
  settings: ExamSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;

  const [schoolLogo, smkBadge] = await Promise.all([
    loadImageAsDataUrl(SCHOOL_LOGO_URL),
    loadImageAsDataUrl(SMK_BADGE_URL),
  ]);

  let y = 14;

  // Header with both uploaded school logos
  if (schoolLogo) {
    doc.addImage(schoolLogo, 'PNG', margin, y, 18, 18);
  }
  if (smkBadge) {
    doc.addImage(smkBadge, 'PNG', pageWidth - margin - 26, y + 1, 26, 15);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 92, 88); // Deep Integral Teal #0F5C58
  doc.text('SMK INTEGRAL HIDAYATULLAH MARISA', pageWidth / 2, y + 5, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.examTitle.toUpperCase(), pageWidth / 2, y + 11, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Mata Pelajaran: ${settings.subject} · ${settings.gradeLevel} · Laporan Hasil & Pembahasan Resmi`,
    pageWidth / 2,
    y + 16.5,
    { align: 'center' }
  );

  y += 22;
  doc.setDrawColor(15, 92, 88);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Student Identity & Verdict Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Identitas Peserta Ujian', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Nama Siswa   : ${session.studentName}`, margin + 4, y + 12.5);
  doc.text(`Kelas / Jur. : ${session.studentClass}`, margin + 4, y + 18);
  doc.text(`No. Absen    : ${session.absenNumber}`, margin + 4, y + 23.5);
  doc.text(
    `Integritas   : ${session.violationCount}/${settings.maxViolations} Pelanggaran (${
      session.status === 'terminated_violation' ? 'Dihentikan Otomatis' : 'Selesai Normal'
    })`,
    margin + 4,
    y + 29
  );

  // Score & Pass/Fail badge on right side
  const scoreBoxX = pageWidth - margin - 52;
  const isPassed = summary.passed;
  doc.setFillColor(isPassed ? 236 : 254, isPassed ? 253 : 242, isPassed ? 245 : 242);
  doc.setDrawColor(isPassed ? 5 : 220, isPassed ? 150 : 38, isPassed ? 105 : 38);
  doc.roundedRect(scoreBoxX, y + 3, 48, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(isPassed ? 5 : 185, isPassed ? 120 : 28, isPassed ? 85 : 28);
  doc.text('NILAI AKHIR', scoreBoxX + 24, y + 8.5, { align: 'center' });

  doc.setFontSize(18);
  doc.text(`${summary.percentage.toFixed(1)}`, scoreBoxX + 24, y + 18, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text(isPassed ? 'STATUS: LULUS' : 'STATUS: TIDAK LULUS', scoreBoxX + 24, y + 24.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`KKM Minimal: ${summary.passingScore}`, scoreBoxX + 24, y + 29, { align: 'center' });

  y += 40;

  // Breakdown summary line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  const summaryLine =
    summary.sectionB.totalCount > 0
      ? `Ringkasan Skor: Bagian A (PG): ${summary.sectionA.earned}/${summary.sectionA.max} · Bagian B (Isian): ${summary.sectionB.earned}/${summary.sectionB.max} · Bagian C (Essay): ${summary.sectionC.earned}/${summary.sectionC.max} · Total Poin: ${summary.totalScore}/${summary.maxScore}`
      : `Ringkasan Skor: Pilihan Ganda: ${summary.sectionA.earned}/${summary.sectionA.max} · Essay: ${summary.sectionC.earned}/${summary.sectionC.max} · Total Poin: ${summary.totalScore}/${summary.maxScore}`;

  doc.text(summaryLine, margin, y);

  if (session.teacherNote) {
    y += 6;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 92, 88);
    const noteLines = doc.splitTextToSize(`Catatan Guru: ${session.teacherNote}`, contentWidth);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4;
  }

  y += 7;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 92, 88);
  doc.text('PEMBAHASAN LENGKAP SOAL & JAWABAN', margin, y);
  y += 6;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  for (const item of summary.results) {
    const q = item.question;
    const sectionText =
      q.section === 'A'
        ? 'Pilihan Ganda'
        : q.section === 'B'
          ? 'Isian Singkat'
          : summary.sectionB.totalCount > 0
            ? 'Bagian C · Essay'
            : 'Bagian B · Essay';
    const qTitle = `Soal #${q.number} (${sectionText} · ${q.difficulty} · ${item.earnedPoints}/${item.maxPoints} poin)`;
    const qLines = doc.splitTextToSize(q.questionText, contentWidth - 4);
    const ansLines = doc.splitTextToSize(
      `Jawaban Siswa: ${item.studentAnswer || '(Kosong)'}`,
      contentWidth - 4
    );
    const keyLines = doc.splitTextToSize(
      `Kunci / Acuan: ${q.correctAnswer}`,
      contentWidth - 4
    );
    const expLines = doc.splitTextToSize(`Pembahasan: ${q.explanation}`, contentWidth - 4);

    const blockHeight =
      8 + qLines.length * 4 + ansLines.length * 4 + keyLines.length * 4 + expLines.length * 4 + 6;
    ensureSpace(blockHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    if (item.isCorrect) {
      doc.setTextColor(5, 150, 105);
    } else if (item.isPartial) {
      doc.setTextColor(217, 119, 6);
    } else {
      doc.setTextColor(220, 38, 38);
    }
    doc.text(qTitle, margin, y);
    y += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(qLines, margin + 2, y);
    y += qLines.length * 4 + 1;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(ansLines, margin + 2, y);
    y += ansLines.length * 3.8 + 0.8;

    doc.setTextColor(15, 92, 88);
    doc.text(keyLines, margin + 2, y);
    y += keyLines.length * 3.8 + 0.8;

    doc.setTextColor(71, 85, 105);
    doc.text(expLines, margin + 2, y);
    y += expLines.length * 3.8 + 3;

    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
  }

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `SMK Integral Hidayatullah Marisa · ${session.studentName} (${session.studentClass}) · Halaman ${i} dari ${totalPages}`,
      pageWidth / 2,
      pageHeight - 8,
      { align: 'center' }
    );
  }

  const safeName = session.studentName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Hasil_PSAS_${safeName}_${session.studentClass.replace(/\s+/g, '_')}.pdf`);
}
