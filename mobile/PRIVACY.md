# Interleaf for Android privacy notice

Interleaf works without an account. The app does not include advertising or analytics services. Reading and organizing local books works offline.

## On your device

The app stores imported EPUBs and PDFs, covers, library entries, progress, journal entries, preferences, fonts and optional reading-time history in app storage. You can turn off reading-time tracking and clear its history in Settings. Camera access is used for live ISBN detection. Frames are processed locally while scanning. The scanner does not save photos or upload frames. Manual ISBN entry works without camera permission.

Reminders use Android local notifications and require notification permission where applicable. The system may show notification content on your lock screen.

## Optional Google Drive sync

Choose **Settings → Google Drive sync → Sync now** to connect. Automatic sync is off by default. When enabled, it runs while the app is open after startup, returning to the app, reconnecting, editing the library or closing a book. There is no periodic polling. Failed automatic transfers retry on the next sync event. Enable Wi-Fi only to restrict automatic transfers. Manual transfers can use mobile data. The app remembers your file upload choice. The app requests access to its own Drive app data folder and checks the selected account identifier. It saves the identifier and the last sync time locally. Google handles authorization. Interleaf keeps the access token in memory for the request.

Sync transfers titles, authors, cover images, shelves, notes, highlights, reviews, progress, ratings, reading status and per-book session history. If both devices change the reading position, the latest recorded position wins, including when rereading. This depends on accurate device clocks. Separate notes and highlights are merged. Unresolved conflicts require manual sync. Enable file uploads to include your EPUBs and PDFs. Download files separately on a second device. Data has no additional end-to-end encryption. Only upload files you have permission to store.

Disconnect removes the local account link. You can revoke the permission separately in your Google account. Local deletion does not erase Drive copies. Use **Delete cloud data** before disconnecting to remove Interleaf’s synced copies. Another device can upload its local library again when you sync.

## Network requests

- Opening an OPDS catalog contacts its server. Gutenberg searches send the entered query to Project Gutenberg. Interleaf stores custom catalog names and addresses locally, separately from library backups. Do not enter private tokens in catalog addresses. Removing a catalog leaves imported books intact.
- Choosing Download book for a direct link contacts the server you specified. The link is not saved in the book record.
- Optional book suggestions send one author or subject to Open Library when you open Discover or book details. Ranking happens locally. Suggestions are held in memory for up to one hour. Disable them in Settings → Privacy.
- Catalog search and ISBN lookup send submitted queries to Open Library. Opening a preview requests the work description from Open Library. Cover requests send cover IDs to Open Library and Internet Archive. Saved thumbnails are cached separately from backups. Define looks up words locally. Downloading the optional English, Arabic or French dictionary contacts GitHub without sending selected words. Only choosing Look up on Wiktionary sends the word to Wiktionary. You can disable online lookups in Settings. External links and third-party services have their own privacy policies.
- Downloads loads Project Gutenberg listings and cover images. Checking availability from an Open Library preview sends the title to Gutenberg. Title and author matching runs on the device.
- Signed GitHub builds check GitHub Releases by default on launch or resume, at most once a day after a successful automatic check on an unmetered connection. Manual checks can use mobile data. GitHub and its download service receive connection information such as your IP address, the app's user agent and the requested file. Update requests do not include your books, journal, reading history or scanned ISBNs.
- Turn off **Settings → App updates → Automatic updates** to stop future automatic checks and installs. Android controls installation permission. Debug builds do not use the updater.

## Backups and deletion

Manual backups include daily reading totals, per-book session times, goals, reader settings and display preferences. Backups and exported files are unencrypted. Share only with destinations you trust. Android's share sheet passes files to the destination you select. Deleted books stay in Trash until restored or permanently deleted. A local recovery snapshot can retain deleted books until replaced. Recovery copies run while the library is open at the selected frequency and before moving books to Trash. Uninstalling clears app-private storage. Copies you saved or sent elsewhere must be deleted separately.

## Contact

Use the [project issue tracker](https://github.com/Ahmed-Ayari/interleaf_mobile/issues) for general questions. Issues are public. Do not post personal library files, private notes, credentials or backups.
