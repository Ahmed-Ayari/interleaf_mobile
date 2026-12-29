# Interleaf for Android

**Status** · [Interleaf 1.0.1](https://github.com/Ahmed-Ayari/interleaf_mobile/releases/tag/android-v1.0.1) (Android build 3). The signed upgrade on the Galaxy A52s retained the three visible personal books and removed the sample titles from view. The owner confirmed that the Galaxy Tab S7 FE automatically updated from 1.0.0 to 1.0.1. [Release notes](mobile/RELEASE-1.0.1.md).

[Repository](https://github.com/Ahmed-Ayari/interleaf_mobile) · [Mobile code](https://github.com/Ahmed-Ayari/interleaf_mobile/tree/main/mobile) · [Build instructions](https://github.com/Ahmed-Ayari/interleaf_mobile/blob/main/mobile/README.md)

## 1.1.0 release candidate

Android build 4 adds Discover previews, subject recommendations, ISBN lookup, EPUB attachment, six free classics and an optional Google Books search through Vercel. [Release notes](mobile/RELEASE-1.1.0.md) · [Implementation and tests](mobile/PLAN-1.1.0.md).

The signed 1.0.1 to 1.1.0 upgrade retained the Android 15 emulator library and progress. The automatic update from GitHub remains untested for this draft.

## Project description

Interleaf is a standalone, offline-first Android reading app for personal EPUB libraries and reading journals. The default controls are monochrome. Dark mode and the full-screen reader’s night mode use pure black. Tap the page to show the controls over the text without changing pagination. No account is required. Open Library search and explicit dictionary lookups need the internet. The desktop app stays separate.

React and TypeScript run in Capacitor. Foliate renders the books. Android uses SQLite for reading records, native private files for new EPUBs, IndexedDB for covers, recovery and older or restored EPUBs, and local preferences for goals and reading style.

## Progress

- [x] Phases 1–3 · Standalone Android shell, local imports, library, reader, favorites, notes, basic statistics, Open Library catalogue, full-screen mode and adjustable turns.
- [x] Phase 4 · Contents and chapter jumps, in-book search, draggable progress, estimated remaining time, Literata and Atkinson fonts, paper colors, selected-text lookup through Wiktionary, highlight editing in the journal, orientation lock and keep-awake options.
- [x] Phase 5 · Manual records, one named shelf per book, reading status, filters, sorting, cover and metadata editing, live on-device ISBN scanning with manual entry, confirmed deletion, Android Open with for EPUB content URIs and chunked fingerprinting. Imports are capped at 300 MiB.
- [x] Phase 5 · Manual backup, validated restore of missing records and a rolling local recovery snapshot. The archive includes book records, covers, EPUBs and journal entries. It excludes device settings and activity history.
- [x] Phase 6 · Entry editing and deletion, highlight recoloring, per-book reviews, standalone book notes, Markdown formatting controls and rendered preview, tags, journal search, quote PNG sharing and Markdown export.
- [x] Phase 7 · Discover ranks unread books locally. Similar books match author or shelf. Open Library results can be saved as manual Want to read records.
- [x] Phase 8 · Monthly reading calendar, active days, annual reading-hour goals and CSV reports based on local reading history.
- [x] Phase 9 · Settings, themes, accents, home sections, guide, reader font import, privacy, storage totals and opt-in Android reminders implemented. The A52s displayed storage totals and Android posted a scheduled preview. Arabic dialogs and reader controls passed narrow-screen tests. Android 15 delivered a daily reminder and scheduled the next day. Both system bars hid during reading and returned on exit. Arabic coverage remains partial.
- [x] Phase 10 · Signed APK and AAB signatures verified. Android 15 emulator clean install, debug-to-release restore, restart and duplicate checks passed after fixing Android file storage. Automated accessibility scans, six simulated viewport checks and a 3,000-book fixture passed. On the A52s, the tester confirmed clear, ordered TalkBack announcements in Settings after the label update. On a Galaxy Tab S7 FE running Android 14, the debug build filled the ISBN from a live rear camera stream and stopped the camera automatically. All four tabs fit in landscape. The sample reader advanced from 32% to 65% and returned to 32%. Android Back restored both system bars. Broader spoken navigation remains unverified.

## How to use this build

On wide screens the shelf adapts to the window and collection size. Home places reading activity beside the featured book. On the Galaxy Tab S7 FE, the four tabs filled the 1,204 CSS pixel landscape viewport. The reflowable reader measured 485 CSS pixels per column in two-page mode and 900 in one-page mode. Browser tests cover resizing to portrait and restoring the saved spread.

1. In a book, tap the page to reveal controls. Open the list icon for chapters and text search. Drag the bottom slider to move through the book. Open Aa for paper, fonts, orientation, screen and motion options.
2. In Library, use Add manually for a printed book or Import for an EPUB. Open book details and choose Edit book to change the cover, status or shelf. Delete requires confirmation.
3. Open Journal to search text and tags. The pencil edits notes or highlights. Use Share image for a quote card and Export .md for a readable journal.
4. Use Library → Backup → Create backup, then choose a private destination. Restore skips books already present. The unencrypted mobile archive is separate from the desktop SQLite backup. A local snapshot is made before deletion and on library use when due after 24 hours. It can retain deleted records until replaced and is lost when app data is cleared.

## Verification and follow-up

- [x] Android debug build, installation and launch on a Galaxy A52s. Checked the library, manual-entry form, recovery control, reading controls and chapter navigation using bundled content.
- [x] Chrome mobile tests cover reading, swipe recovery, search, chapter and percentage jumps, manual books, shelves, reviews, tagged notes, editing, PNG and Markdown downloads, deletion, invalid archive handling and restoration with temporary data.
- [x] Android 15 accepted a 299 MiB synthetic EPUB from Files. The signed build rendered its chapter immediately after import. Large native EPUBs now load by byte range. Across four cold launches of the signed update, the chapter was visible two seconds after tapping Resume. The debug build applied KEEP_SCREEN_ON and held portrait until orientation lock was disabled.
- [x] A printed book barcode populated a 13-digit ISBN using the A52s camera. Android 15 offered Quick Share, Drive and Gmail for a CSV export. No file was sent. With charging override disabled and a 15-second timeout, the emulator stayed awake for 19 seconds and released the wake flag on exit.
- [x] Release lint reported zero errors and one warning for generated Cordova configuration. The npm production audit reported no known vulnerabilities.
- [x] An isolated Tab S7 FE browser preview restored and exported three synthetic books. The signed Android 15 emulator restored all three from that archive. The tablet displayed the first 48 items from a 3,000-record library in 128 ms in one browser run and filtered to the last record.
- [x] The Android 15 emulator retained its existing library during the signed upgrade from build 1 to build 2. An isolated app with a local feed automatically updated from 1.0.0 to 1.0.1 after source permission. The signed app reported no public stable release, as expected before publication.
- [x] Extended automated checks to Backup, manual entry, the reader, contents, reading style and saving a page. The expanded suite passed.
- [x] In two 33-second samples on the USB-powered Tab S7 FE, the isolated debug app's main process used 0.15 CPU seconds on a static reading page and 0.26 CPU seconds in the background. Its proportional memory at the end of each sample was 150 and 96 MiB. These figures exclude separate WebView processes. Android reclaimed the app under memory pressure in an earlier background run. Relaunch retained the sample note and reading position.
- [ ] Confirm a public GitHub update when a newer stable version is published. Tablet TalkBack spoke some controls but not all. Further spoken testing is deferred. USB charging precluded a battery drain measurement.
- [ ] Desktop snapshot interoperability, additional recovery history and production release checks remain open. Rich formatting uses Markdown with a preview, not a WYSIWYG editor. No cloud synchronization is planned for this milestone.

## Build and checks

Run from the mobile directory using Node 24 or 26, Android SDK 36 and JDK 21. Install with `npm ci --allow-remote=root`, run `npm run android` and `npm test`, then run `gradlew.bat assembleDebug` from the Android directory. The APK is generated locally under `mobile/android/app/build/outputs/apk/debug/`. Build artifacts and personal library files are excluded from source control.
