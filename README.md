<img src="docs/brand/interleaf.png" width="80" alt="" />

# Interleaf for Android

Interleaf is an offline-first EPUB reader and reading journal for Android 7.0 and later.
Import your own books, pick up where you left off, and keep notes alongside the passages
that inspired them. Your library stays on your device. No account or desktop app is required.

[Try Android 1.4 Beta 2](https://github.com/Ahmed-Ayari/interleaf_mobile/releases/tag/android-v1.4.0-beta.2) for PDF support, optional automatic Drive sync, offline dictionaries and book suggestions in Discover. Back up your library before installing. The stable Android download is still 1.3.2.

**[Download Interleaf 1.3.2 for Android](https://github.com/Ahmed-Ayari/interleaf_mobile/releases/download/android-v1.3.2/Interleaf-1.3.2.apk)** · [Release notes](mobile/RELEASE-1.3.2.md) · [Privacy](mobile/PRIVACY.md) · [Build guide](mobile/README.md) · [Project progress](INTERLEAF_ANDROID.md)

<p align="center">
  <img src="docs/screenshots/android/start.png" width="30%" alt="Home with a featured book, reading goal and first-book guide">
  <img src="docs/screenshots/android/dark-library.png" width="30%" alt="Dark library with status filters and three sample books">
  <img src="docs/screenshots/android/read.png" width="30%" alt="Low Tide open in the reader with text settings and a progress slider">
</p>

## In development for 1.4

The development build has three tabs. Use **Library → Add → Search Open Library** for titles, authors and ISBNs. On Android, **More sources** includes Project Gutenberg search, Wikisource classics, custom OPDS 1 catalogs and direct HTTPS EPUB imports up to 32 MB. Use a direct file link without redirects or sign-in. Select **Attach EPUB** on a saved record to add your own copy and keep the journal.

Select a word and choose **Define** to look it up in the optional Simple English dictionary. Download or remove the pack under **Settings → Dictionaries**. [Dictionary sources and license](mobile/dictionaries/README.md).

## Book controls

Hold a cover to open quick actions. Tap once for book details, notes and reviews.

<p align="center">
  <img src="docs/screenshots/android/quick.png" width="30%" alt="Compact menu beside a library book">
  <img src="docs/screenshots/android/details.png" width="30%" alt="Book details and journal">
</p>

Screenshots use test books. New libraries start empty.

## Start reading

Install the signed APK from [GitHub Releases](https://github.com/Ahmed-Ayari/interleaf_mobile/releases/tag/android-v1.3.2). If you already use a debug build, [back up your library first](#back-up-before-switching-builds).

1. New libraries start empty. Tap **Import** to choose a DRM-free EPUB up to 300 MiB.
2. Swipe to turn pages. Tap the page to show controls, then **Aa** to adjust the font,
   spacing, paper color and page-turn animation.
3. Select a passage to highlight it or add a note. Tap its **Journal** entry to return to the page.

## Explore your library

- **Library** organizes books by shelf, status, rating and favorites. Add print books manually or tap **Scan ISBN** and center the printed barcode in the live camera guide. The number fills in automatically. Deleting a book removes its local copy, notes and review. A recovery snapshot may retain a copy.
- Open Library search saves book details. Import an EPUB separately to read the book.
- **Journal** collects highlights, notes and reviews. Search by tag, export Markdown or share a passage as a quote image.
- **Home → Today’s reading → Reading report** shows a calendar and yearly reading goal. Export monthly totals as CSV.
- **Settings** controls appearance, custom fonts, home sections, reminders, reading-time tracking and online lookups. The Arabic interface supports right-to-left layouts, localized journal exports and right-aligned quote cards.

## Tablet reading and live scanning

Wide windows fit more of the library. Choose **Aa → Page layout** to switch between one page and a two-page spread in reflowable books. Scanning uses the live camera and fills the ISBN field automatically.

<p align="center">
  <img src="docs/screenshots/android/tablet-home.png" width="39%" alt="Tablet Home with reading activity beside the featured book">
  <img src="docs/screenshots/android/tablet-reader.png" width="39%" alt="Two-page layout in a test EPUB">
  <img src="docs/screenshots/android/live-scanner.png" width="12%" alt="Live scanner guide with a simulated barcode">
</p>

## GitHub updates

Signed APKs check for stable updates on unmetered networks. Use **Settings → App updates** to check immediately or switch off automatic updates. Android may request permission to install from this source. Eligible Android 12 and newer devices can apply verified updates when you leave the app from Home. If Android requires confirmation, choose **Install update** in Settings.

## Back up before switching builds

**The debug and signed APKs use different signing keys.** Android cannot install one over
the other. Uninstalling removes local books, notes, settings and the recovery snapshot.

1. Choose **Library → Backup → Create backup**. Save the unencrypted `.interleaf` file somewhere private outside the app.
2. Verify the backup on another installation before removing the original. Keep your source EPUBs.
3. Install the new build, then choose **Library → Backup → Restore** and select the archive.

Restore adds missing books and preserves existing records. The archive includes EPUBs, covers,
reading positions and journal entries. It excludes activity history, preferences and custom fonts.
Desktop backups use a different format. There is no automatic cloud or desktop sync.

## Build and test

Use Node.js 24 or 26, npm, JDK 21 and Android SDK 36. Set `JAVA_HOME` and `ANDROID_HOME`.
The browser tests also require Chrome. From the repository root in PowerShell, run

```powershell
Set-Location mobile
npm.cmd ci --allow-remote=root
npm.cmd run android
npm.cmd test
npm.cmd run test:compatibility
Set-Location android
.\gradlew.bat assembleDebug
```

The APK is at `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
See the [mobile guide](mobile/README.md) for browser development, storage and release signing.

## Project background

This fork adapts [Interleaf](https://github.com/sometabs/interleaf) for Android.
The mobile app lives in [mobile/](mobile/). The original Windows and Linux instructions
are in the [desktop README](README-desktop.md).

[MIT license](LICENSE)
