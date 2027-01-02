# Interleaf for Android

Standalone reading app in development. See [project progress](../INTERLEAF_ANDROID.md). Run from this directory inside the desktop repository with Node 24 or 26, npm, Android SDK 36 and JDK 21. Set ANDROID_HOME and JAVA_HOME to the SDK and JDK directories.

```powershell
npm.cmd ci --allow-remote=root
npm.cmd run android
npm.cmd test
Set-Location android
.\gradlew.bat assembleDebug
```

The remote dependency is the same pinned Foliate tarball used by desktop. The Android script copies the desktop EPUB safety and cleanup helpers, type-checks the mobile app, builds the web bundle and syncs Capacitor. The Gradle command produces `android/app/build/outputs/apk/debug/app-debug.apk`.

For browser development run `npm.cmd run dev`. Run `npm.cmd test` with Chrome installed. It tests the empty production library and builds a separate preview under `.cache/test-dist` for tests that need sample EPUBs. The smoke test imports a local sample through the file chooser, advances a page, reloads, checks restored progress and returns to the imported collection.

## 1.4 beta

See [beta behavior and verification](../docs/android-1.4.0-plan.md). The PDF reader uses PDF.js with bundled fonts and CMaps. Text search, highlighting and dictionary lookup require a text layer. Image-only scans have no OCR.

Dictionary packs are fetched on demand from the main branch. Publish the three files in `mobile/dictionaries` before testing live downloads. The client checks the SHA-256 digest of each download before importing it. For local testing, dictionary-test.mjs serves the files from disk.

The derived word lists are released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Sources are [Simple English Wiktionary](https://simple.wiktionary.org/) and [English Wiktionary](https://en.wiktionary.org/) contributors via [Kaikki](https://kaikki.org/). The build script normalizes headwords, selects short English glosses, drops duplicates and compresses the result. Run node dictionary-build.mjs with the Simple English compressed JSONL extract, or supply an uncompressed [Arabic](https://kaikki.org/dictionary/Arabic/) or [French](https://kaikki.org/dictionary/French/) JSONL file and the second argument ar or fr.

## Data and limitations

Android stores reading records, ratings and journal entries in native SQLite. The first launch imports existing IndexedDB records without deleting them. New Android imports are written to private device files. Existing and restored EPUBs and cover images use IndexedDB. Android migrates settings, daily goals and reading time from WebView storage to SQLite. The browser preview uses localStorage for these values. The browser preview keeps reading records in IndexedDB. Clearing app data or uninstalling removes imports and progress. Keep original EPUB files elsewhere. Browser and Android libraries are independent. Library → Backup creates a mobile-only .interleaf archive. Restore adds missing books without overwriting existing records. The device also stores one recovery snapshot when the library is opened or changed after 24 hours, and before deleting a book. This unencrypted snapshot may contain deleted items and is lost on uninstall. Export a separate copy before changing phones. The desktop backup format is different. There is no account or cloud sync. Search Open Library sends submitted queries directly to Open Library.

In a reflowable EPUB, tap **Aa → Page layout** on a wide landscape screen. **Auto** uses two pages when the reading area is at least 900 CSS pixels wide and both columns can fit the selected text size. Choose **One page** or **Two pages** to override it. Narrow windows and portrait use one page until the spread fits again. A short chapter can end before the second column.

Use trusted DRM-free EPUBs and PDFs up to 300 MiB. Duplicate detection hashes one MiB at a time. When reopening native EPUBs of at least 16 MiB, the reader requests only the ZIP ranges it needs in chunks up to 768 KiB. Large imports and backups still require free memory and storage. Use the Android file manager’s Open with action for files served as application/epub+zip or application/pdf. For printed books, choose Add manually → Scan ISBN and center the barcode in the live preview. Interleaf checks the EAN-13 checksum and accepts book prefixes 978 and 979. The preview stops after detection or cancellation. Frames stay in memory on the device. Manual entry works without camera permission. Saved marks a book as a favorite. The reader notebook saves page locations and optional notes in Journal. Tap a journal entry to revisit that passage. Night mode and font size persist locally. Tap the reading area to hide or show controls. Android Back returns to the originating tab, clears search or returns Home, then minimizes the app.

The smoke test also checks favorites, duplicate import, journal persistence and night mode. It exercises details, ratings, highlight selection, goal changes and the Open Library screen without submitting network requests. Tap Today’s reading to see the last seven days and adjust the 15-minute default. Time counts while the reader is visible, with a three-minute idle limit.

## Page turns

Open **Aa → Page turn** in a reflowable EPUB. Paper uses a moving edge and a 460 ms full-page slide. Swift takes 270 ms without the edge. Instant skips the settling animation. Partial swipes settle sooner. The preference is local and the system reduced-motion setting overrides it. Fixed-layout EPUBs retain Foliate’s own controls.

The mobile Vite plugin adapts the pinned Foliate paginator at build time. Recheck the hooks and rerun the smoke tests when changing Foliate. Test both single-chapter pagination and chapter boundaries.

## Personalization

Open Settings beside Import. System follows Android appearance. Reader paper and night mode remain separate. Hide or restore Home sections and replay the three-step guide from Settings.

Import one TTF, OTF, WOFF or WOFF2 file up to 8 MiB. Importing replaces the previous custom font. Fonts, preferences and reading-time history are local to this installation and excluded from book backups.

Turning off online lookups hides Open Library search and Wiktionary. Disabling time tracking preserves existing history and reading positions. Storage shows imported EPUB bytes and the recovery copy separately. Clearing time history leaves books, notes and reading positions intact.

Daily reminders default to off. On Android, test permission denial, enabling, rescheduling and cancellation with the screen locked. Delivery may be delayed by Android power management. Browser tests cannot verify delivery.

Run `npm.cmd run build` then `npm.cmd test` with Chrome installed to run the reader, library, UI and settings suites.

## Catalog search and reading reports

Library → Add → Search Open Library lets readers save metadata without importing a file. Matching editions link to existing books.

Expand Today’s reading on Home and tap Reading report. Select a day for its duration or browse earlier months. Filled days use the current daily goal. Each calendar year has its own hour target, initially 50 hours. CSV export contains monthly totals in seconds and active days for the displayed year. Untracked periods contribute zero.

The discovery suite uses a simulated Open Library response and a fixed date to check persistence, duplicate detection, calendar boundaries and CSV totals.

## Release preparation

GitHub APK releases use the latest stable release endpoint for this fork. Publish the Android release as the repository's latest stable release with a tag of the form `android-vX.Y.Z`, an asset named `Interleaf-X.Y.Z.apk`, and matching Android `versionName`. Increase both the three-part version and `versionCode` for every public upgrade. Keep the signing identity unchanged. A draft or prerelease cannot trigger an automatic installation.

The app compares the GitHub asset size and SHA-256 digest, application ID, stable version, version code and signing certificate before staging an update. Automatic checks run at launch or resume on unmetered networks. Android 12+ can install in the background after source approval when leaving Home without an active reader, transfer or editor. On older devices and when confirmation is required, use Settings. The updater is disabled for debug installations. This distribution targets direct GitHub installs. Prepare a separate store build without the self-installer before considering Google Play.

From `mobile`, run `npm.cmd run android` and `npm.cmd test`. Then in `mobile/android` with the Android SDK and JDK 21 configured, run `.\gradlew.bat :app:lintRelease :app:assembleRelease :app:bundleRelease`. Check `app/build/reports/lint-results-release.html` and the artifacts in `app/build/outputs`.

With no signing credentials, release builds are unsigned. For signing, supply these environment variables from a private secret store, with the keystore outside the repository.

- `INTERLEAF_KEYSTORE` holds the absolute keystore path.
- `INTERLEAF_KEY_ALIAS` identifies the upload key.
- `INTERLEAF_STORE_PASSWORD` and `INTERLEAF_KEY_PASSWORD` unlock the store and key.

A partial configuration stops Gradle. Verify the signing certificate against the intended distribution identity before uploading. Increment versionCode for subsequent releases. The debug app uses the same application ID. Test a differently signed build on a separate device or profile with no conflicting installation. Export a library backup before removing any installation.

The accessibility suite uses axe-core in isolated Chrome, checks narrow and tablet layouts, then seeds a temporary 3,000-record library. It checks the 48-book batch size and filtering beyond the first batch. Timing is diagnostic and depends on the host. Before distribution, manually check TalkBack focus, large text, Android notification delivery, offline imports, backup round trips and upgrades on multiple Android versions.

### Compatibility checks

Run `npm.cmd run test:compatibility` after building the web bundle. The test covers Settings, all four tabs, the calendar and opening a sample book in six independent mobile Chrome contexts. It checks horizontal overflow and uncaught page errors. The 320×568, 412×915 and 768×1024 layouts use English. The 360×800, 740×360 and 1280×800 layouts use Arabic with the dark theme.

These are simulated viewports. Android WebView, notification delivery, adaptive launcher icons and screen reader behavior still need native checks. Physical testing so far covers the Galaxy A52s on Android 14 with a 1.1 font scale.

In Android Settings within Interleaf, Test notification schedules one preview without changing the daily schedule. Android may delay the preview. On the A52s, the OS posted the preview and the test restored the prior permissions afterward. The A52s captured a printed ISBN. A TalkBack check led to clearer Settings labels. Test spoken navigation in the reader, library and journal before distribution.

### Debug to signed migration

Android 15 emulator testing with WebView 124 exposed an IndexedDB InvalidBlob error when storing an EPUB backed by a document picker slice. Restore now stores the bytes it verifies in independent chunks. A debug export with three synthetic records restored successfully on a clean signed install. After force-stop and relaunch, the imported book opened, the saved position appeared, and the shelf, status, review, note and tag remained. A second restore skipped existing records.

Before changing signing identities, export the library outside the installation. Check the backup on another installation before removing the original. Manual archives include tracked time, reading goals, display preferences and reader settings. Restore fills in missing keys and keeps existing settings. Custom fonts, device permissions, reminders and privacy switches stay on the device. Automatic recovery snapshots contain the library only.

## Attaching an EPUB or PDF in the development build

Open a saved catalog or manual record and choose **Attach EPUB or PDF**. Confirm the selected book. If the same file already exists, the app asks before merging. The selected record takes priority for conflicting metadata, rating and cover. Both journals, favorites and the existing EPUB position are kept. A recovery copy is made before merging.

## Android catalog downloads

Under Library → Add → More sources, open Project Gutenberg to browse and search, or connect an OPDS 1 catalog with a public HTTPS feed address. Only compatible entries appear. Use a feed without a password or token. Remove a saved catalog with its trash button. Downloaded books stay in the library.

The reader accepts UTF-8 Atom feeds up to 2 MiB and direct EPUB and PDF acquisitions up to 32 MiB. Navigation and downloads stay on the feed origin, including up to three HTTPS redirects. Generic URL imports do not follow redirects. OPDS 2 JSON, authenticated feeds and third-party download hosts are not supported.

The browser test in opds-test.mjs uses a mock Capacitor network bridge and a generated EPUB. Native URL tests run under :app:testDebugUnitTest.
