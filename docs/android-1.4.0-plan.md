# Interleaf 1.4.0 beta 2

Reading, importing, editing and backing up a library work without sign-in. The beta keeps the stable Android application ID and uses version code 12. Use a higher code for a subsequent release.

## Reading and organization

- Import an EPUB or PDF from your device. PDF pages support zoom, vertical scrolling, search, bookmarks, notes, highlights and position restore. Text tools require embedded text.
- Filter Library by format. Add books from Open Library, a direct HTTPS link, Gutenberg or a compatible OPDS Atom catalog. The external Google Books and Vercel endpoints have been removed.
- Download English, Arabic or French vocabulary packs for offline lookup with English definitions. Arabic script selects Arabic automatically. The reader remembers the selected Latin-script dictionary.
- View session history in Book details → Reading statistics.
- Open Library → Library actions → Backup for Trash, recovery options and Google Drive. Automatic copies run while the library is open. Moving a book to Trash also creates a recovery copy.

## Google Drive beta

Open Settings → Google Drive sync and choose Sync now on each device. After a successful sync, you can enable automatic sync on that device. It runs in the foreground after changes, on reopening and on reconnecting. Resolve conflicting edits with Sync now. The app requests the drive.appdata scope. A sync copies metadata and session records. Turn on file uploads to copy EPUBs and PDFs. Download individual files from the backup panel on a second device. For metadata-only use, import identical files and sync again. The app verifies file fingerprints and never matches by title. Automatic sync waits until the reader closes.

A conflict requires choosing a whole record. Cancel preserves both versions. The app never assumes the higher percentage is correct. Shelf names are combined. Local deletion does not delete cloud copies. Disconnect forgets the local link. Delete cloud data removes synced records and files. The app does not add end-to-end encryption. See [the privacy notice](../mobile/PRIVACY.md).

## Before public distribution

- Enable Drive API, configure consent and register the Android OAuth client for app.interleaf.reader using signing SHA-1 03:91:59:46:16:26:96:81:FE:C0:80:E2:72:8B:E9:A6:B3:48:85:0C. Register the Play app signing certificate separately if different.
- Verify consent, revocation, two-device sync, large file transfers, conflict resolution and deletion with a designated test account. The automated Drive service is simulated.
- All three dictionary packs are published. The live downloads matched the pinned SHA-256 digests.
- Keep the stable release link on 1.3.2 pending beta verification.
