# Security Specification — PSAS SMK Integral Hidayatullah Marisa

## 1. Data Invariants
1. **Identity Integrity**: Every `examSessions` document MUST bind `studentUid` to `request.auth.uid` on creation and preserve `studentUid` and `startedAt` as immutable fields on update.
2. **Email Verification**: All authenticated reads and writes MUST verify `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: `examSessions` contains `studentEmail` and `studentName`. Only the owning student (`existing().studentUid == request.auth.uid`) or a verified teacher/admin (`isAdmin()`) may `get` or `list` a session.
4. **Terminal State Locking**: Once an `examSessions` document transitions out of `'in_progress'` into `'submitted'` or `'terminated_violation'`, the student can no longer mutate answers, score, or status. Only `isAdmin()` may update post-submission fields (e.g., `teacherNote`, `score`, `passed`).
5. **Question Bank & Settings Integrity**: Only `isAdmin()` may create, update, or delete `/questions/{questionId}` and `/examSettings/{settingId}`. Students can only read active questions and settings.
6. **Temporal Integrity**: `createdAt`, `startedAt`, and `updatedAt` MUST equal `request.time`.
7. **Bounds & Path Hardening**: All document IDs (`questionId`, `settingId`, `sessionId`, `adminUid`) MUST pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string and array enforces explicit `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unauthenticated Session Creation**: Anonymous/null auth attempting `create` on `/examSessions/sess_1`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempting `create` on `/examSessions/sess_2`.
3. **Student Identity Spoofing**: Student A (`uid_a`) attempting `create` on `/examSessions/sess_3` with `studentUid: "uid_b"`.
4. **Shadow / Ghost Field Injection**: Student A creating `/examSessions/sess_4` with an extra undeclared field `isAdminBypass: true`.
5. **Post-Submission Score Tampering**: Student A updating `/examSessions/sess_5` where `existing().status == 'submitted'` to change `score` from `40` to `100`.
6. **Immutability Violation**: Student A updating `startedAt` or `studentUid` on an `'in_progress'` session.
7. **Client Timestamp Forgery**: Student A creating a session with backdated `startedAt` (`!= request.time`).
8. **Cross-Student PII Scraping**: Student A calling `get` or `list` on `/examSessions` belonging to Student B (`studentUid == "uid_b"`).
9. **Non-Admin Question Bank Tampering**: Student A attempting `create` or `update` on `/questions/q1` to alter `correctAnswer`.
10. **Non-Admin Settings Manipulation**: Student A attempting `update` on `/examSettings/global` to change `passingScore` to `0`.
11. **Self-Assigned Admin Escalation**: Student A attempting `create` on `/admins/uid_a` to grant themselves admin privileges.
12. **ID Poisoning / Oversized Payload**: Signed-in user attempting `create` with a 200-char invalid ID (`"bad/id$..."`) or a 5,000-char `studentName`.
