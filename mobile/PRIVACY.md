# Interleaf for Android privacy notice

Interleaf works without an account. The app does not include advertising or analytics services. Reading and organizing local books works offline.

## On your device

The app stores imported EPUBs, covers, library entries, progress, journal entries, preferences, fonts and optional reading-time history in app storage. You can turn off reading-time tracking and clear its history in Settings. Camera access is used for live ISBN detection. Frames are processed locally while scanning. The scanner does not save photos or upload frames. Manual ISBN entry works without camera permission.

Reminders use Android local notifications and require notification permission where applicable. The system may show notification content on your lock screen.

## Network requests

- Discover and ISBN lookup send submitted queries to Open Library. Choosing an online recommendation sends only the selected author or topic as the search term. Interleaf ranks results locally and stores hidden work identifiers on this device. Opening a preview requests the work description from Open Library. Cover requests send cover IDs to Open Library and Internet Archive. Saved thumbnails are cached separately from backups. Define opens selected text in Wiktionary. You can disable online lookups in Settings. External links and third-party services have their own privacy policies.
- The optional **Search Google Books** button sends the entered term to Interleaf’s Vercel function and then to Google Books. Vercel processes network information including your IP address. The function uses temporary per-instance request counters and does not store a search history. Google thumbnails load directly from Google by volume ID when online. Opening a Google Books link uses your browser.
- Free classics requests the chosen English edition from Wikisource WS Export. The app stages the EPUB in its private cache and verifies the file before import.
- Signed GitHub builds check GitHub Releases by default on launch or resume, at most once a day after a successful automatic check on an unmetered connection. Manual checks can use mobile data. GitHub and its download service receive connection information such as your IP address, the app's user agent and the requested file. Update requests do not include your books, journal, reading history or scanned ISBNs.
- Turn off **Settings → App updates → Automatic updates** to stop future automatic checks and installs. Android controls installation permission. Debug builds do not use the updater.

## Backups and deletion

Manual backups include daily reading totals, per-book session times, goals, reader settings and display preferences. Backups and exported files are unencrypted. Share only with destinations you trust. Android's share sheet passes files to the destination you select. Removing a book deletes its live entry, but an earlier copy can remain in the local recovery snapshot until replaced. Uninstalling clears app-private storage. Copies you saved or sent elsewhere must be deleted separately.

## Contact

Use the [project issue tracker](https://github.com/Ahmed-Ayari/interleaf_mobile/issues) for general questions. Issues are public. Do not post personal library files, private notes, credentials or backups.
