# Optional cross-device sync

## Release boundary

1.3 keeps the library on the device. An EPUB already has a content fingerprint, manual books have UUIDs, and new notes and reading sessions have stable IDs. Dates on old notes and shelf names are local identifiers only. An exported backup remains unencrypted and must never be sent to the sync service automatically.

## First connection

1. Keep sync off until the reader opens Settings → Sync & Backup → Enable sync. Never prompt at startup. Offer Google and email link sign-in through Supabase Auth.
2. Create an encrypted library or unlock an existing one by pairing with a trusted device or entering a recovery key. Explain and test recovery before enabling uploads. Signing in alone must never unlock a library. Use reviewed end-to-end encryption libraries and protect device secrets in Android Keystore.
3. Preview the merge and offer a local backup first. Detect overlapping imports from the same backup. Assign stable identities to legacy notes and shelves before uploading. Ask about ambiguous duplicates instead of merging on title alone.
4. Sync metadata, positions, annotations, reviews, shelf memberships, goals and sessions. Keep theme, reading mode, margins, fonts, device permissions and reminders local. EPUB transfers require a separate opt-in. Show storage used, file sizes and a Wi-Fi-only switch.

## Local writes and remote delivery

- Opening a book, saving and searching must work with airplane mode, an expired account or a failed service. Commit each edit with a durable pending change in the same local transaction. Cover updates made through SQLite, IndexedDB and preferences. Reconcile interrupted native mirror writes before sending anything.
- Add authenticated sync routes alongside the existing Vercel proxy. Keep the public catalogue and update routes independent. Authorize every request against its library owner. Use private Supabase tables and storage with per-account isolation. Never ship service credentials or log plaintext reading data.
- Send encrypted changes with opaque operation IDs and revisions. Fetch changes after a per-device cursor. Advance it only after applying a complete batch. Acknowledge retries idempotently. Use bounded backoff, manual retry and a last-success timestamp.
- Transfer encrypted EPUBs directly to private storage using short-lived, scoped upload and download grants. Reserve quota before issuing an upload grant. Verify downloaded content before making it available locally. A full quota must never block local reading.

## Conflicts and recovery

| Concurrent edits | Result |
| --- | --- |
| Reading position | Offer the most recent session and retain the alternate position. Never move an open reader unexpectedly. |
| Notes or reviews | Keep both independent additions. Preserve both versions of conflicting edits for review. |
| Memberships | Merge independent additions. Apply removals only to memberships the removing device had seen. |
| Reading time | Deduplicate by session ID. Record active intervals before enabling sync so overlaps count once. Keep historical daily aggregates separate from sessions already represented in them. |
| Deletion | Keep a recoverable deletion marker. Devices returning after retention expires must reconcile against a fresh snapshot before pushing. |

Show connected devices, revoke access, sign out without deleting local books and offer separate cloud deletion. Prevent pending changes from crossing accounts. Document retention, quota, operating budget, account recovery and key rotation before opening enrollment.

## Acceptance checks

Test two devices editing offline in opposite orders, connection loss after server acknowledgment, repeated imports, device clock skew, simultaneous reading, revoked access, lost-device recovery, expired grants, quota exhaustion and account deletion. Verify no sync requests occur before opt-in or after sign-out. Repeat core reading tests with both services unavailable.
