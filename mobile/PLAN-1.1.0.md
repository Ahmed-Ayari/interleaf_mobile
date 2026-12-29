# Interleaf 1.1.0 · Discover and reading lists

Proposed scope against Android 1.0.1. No new account or paid service required for the core experience.

**Release goal** — Find a book, understand why it is recommended, save it once and later attach an EPUB without losing the journal.

## 1. Catalog and covers

- [x] Expand the Open Library search in `features.tsx`. Normalize work and edition identifiers, title, authors, ISBN, language, year, subjects and cover references. Keep edition-specific fields together. Fetch descriptions only when opening a preview and tolerate missing metadata.
- [x] Share search and ISBN lookup with the manual editor. Offer a lookup after scanning and let the reader confirm changes. Never silently replace edits or a custom cover.
- [x] Show cover thumbnails with a generated fallback. Separate replaceable cached thumbnails from user-selected covers. Respect provider storage and attribution terms. Do not inflate the 64 MiB backup manifest with fetched thumbnails.
- [ ] Benchmark 30 known titles across Arabic, French and English, including recent editions, translations and missing ISBNs. Record correct matches in the first five results, edition accuracy, usable covers, latency and requests per search.
- [x] Decide whether to add Google Books using the same benchmark. Require measurable gains, acceptable terms, quota handling and a restricted credential strategy before shipping it. No credentials in source control.

**Exit check** — A missing cover, timeout or rate limit leaves search results usable. With online lookups off, no catalog or thumbnail requests leave the device.

### First catalog comparison

For each language, ten public queries were submitted once per provider. Results count the first title matching after case, whitespace and punctuation normalization in the top five. Cover counts indicate a returned thumbnail reference on that match. The sample does not measure exact edition accuracy or guarantee that each image loads.

| Provider | Language | Top five | First result | Cover references | Mean ms |
|---|---|---:|---:|---:|---:|
| Open Library | English | 10 | 9 | 10 | 893 |
| Google Books | English | 10 | 7 | 9 | 1072 |
| Open Library | French | 10 | 10 | 10 | 983 |
| Google Books | French | 10 | 7 | 6 | 1161 |
| Open Library | Arabic | 8 | 7 | 5 | 791 |
| Google Books | Arabic | 10 | 10 | 8 | 1189 |

Keep Open Library as the default. Google Books supplied three additional Arabic cover references and matched two more Arabic titles. The optional fallback now uses an explicit search button and a Vercel function. The comparison used a local credential. No Google credential is required by the Android build.

Verified a live edition lookup for ISBN 9780140328721, including a loaded thumbnail, a cache hit on reload and manual title preservation. More edition checks are pending.

## 2. Preview and save

- [x] Use a cover grid that adapts to phone and tablet widths. Open a preview with synopsis, author, publication information, language and a clear primary action.
- [ ] Show **Want to read** for new titles, **View in library** for saved entries, and **Read** or **Resume** only where a local file exists. Explain that saving adds a record. Let readers attach an EPUB from the saved book.
- [x] Match exact edition identifiers first. Show possible matches by title and author for confirmation. Keep different translations and editions distinct.

**Exit check** — Repeated searches, scans and saves do not create duplicate records. Saving works without a cover or description.

Android 15 emulator checks passed for live search, preview formatting, saving a reading-list entry, cover persistence after restart and phone and wide layouts. Existing signed installs were left untouched using a separate test package. The preview supports publication year and ISBN when available. A preview with an uncertain title match offers a separate edition action.

## 3. Attach an EPUB safely

- [x] Reuse import validation and file fingerprinting in `main.tsx`. A manual ID differs from the file hash required by `transfer.ts`. Stage the file and verify the new record before retiring the manual entry. Make interruption recoverable across native storage and IndexedDB.
- [x] Preserve review, notes, dates, rating, status, shelf, favorite, custom cover and edited metadata. Keep existing reading position if the file is already imported. Ask before merging conflicting records.
- [ ] Test cancellation, invalid files, duplicate imports, low storage, interruption, restart, deletion, recovery and backup round trips. Restore a 1.0.1 backup.

**Exit check** — One readable book remains after success. A failed attachment leaves the original record usable and unchanged.

Verified attachment and duplicate merging on the Android 15 emulator with a custom cover, shelf, rating, favorite, review and note. Simulated a failed SQLite write and verified recovery after force-stop. Browser tests covered invalid input, cancellation, an aborted IndexedDB transaction and backup restoration. Actual disk exhaustion and a historical 1.0.1 backup remain untested.

## 4. Recommendations

- [x] Keep **From your library** offline. Rank unread books by favorite authors, ratings, shelves and shared subjects where available.
- [x] Add **Find similar books** to details. On explicit request, search online by subjects or author, then rank locally. Show the reason for each suggestion. Exclude existing works and dismissed suggestions. Avoid sending reviews, notes or the full reading history.
- [x] For an empty library, offer search and genre browsing. For sparse metadata, fall back to author matches. Explain online requests in Settings and privacy documentation.

**Exit check** — A reader can discover an unfamiliar title and see why it appeared. Offline readers retain local recommendations.

Live Android 15 emulator testing returned science fiction titles and nine other H. G. Wells works after saving The Invisible Man. Suggestions use a single selected topic or author per request. The app ranks the returned titles locally. Hidden work IDs are device preferences and can be reset in Discover.

## Release checks

- [ ] Test light, dark, Arabic RTL, large text, long titles, phone and tablet widths. Cover loading must not shift controls.
- [ ] Run the regression suite, verify a signed upgrade from 1.0.1, and test the automatic update path separately. The owner confirmed the 1.0.0 to 1.0.1 automatic update on the Galaxy Tab S7 FE.
- [x] Review network disclosures, provider attribution, screenshots and release notes before publication.

## Final release checks

- [x] Added six [Wikisource](https://wikisource.org/wiki/Wikisource:WS_Export) editions. All six opened on the emulator. Tested cancellation and retry after connectivity loss.
- [x] Deployed the optional Google Books fallback through Vercel. Verified a live lookup and save. The production key stays on Vercel. Request counters are per server instance.
- [x] Ran browser regression, six viewport checks, release unit tests, lint, APK and AAB signature verification and a signed 1.0.1 upgrade on Android 15. Lint flagged Capacitor’s generated config.xml as unused.
- [ ] After publication, verify a live automatic update to 1.1.0. Keep the release in draft until approved.

## Proposed follow-up

Consider more verified editions and languages. Defer trending charts until there is a reliable popularity feed.
