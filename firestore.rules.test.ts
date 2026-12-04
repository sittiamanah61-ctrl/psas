/**
 * Security Rule Verification Spec for PSAS SMK Integral Hidayatullah Marisa
 * Covers the Dirty Dozen adversarial payloads against DRAFT_firestore.rules / firestore.rules
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated create on /examSessions', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email spoof create on /examSessions', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Student A spoofing studentUid of Student B', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection (isAdminBypass: true)', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Post-submission score tampering by student', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Immutable startedAt/studentUid mutation', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Client-backdated startedAt timestamp forgery', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Cross-student PII scraping via get/list', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Non-admin mutating /questions/q1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Non-admin mutating /examSettings/global', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Self-assigned admin escalation on /admins/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'ID poisoning & oversized payload (>120 chars studentName)', expected: 'PERMISSION_DENIED' },
];
