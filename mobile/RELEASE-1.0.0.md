# Interleaf for Android 1.0.0

Interleaf is a standalone EPUB reader for Android 7.0 and later. Your library, progress, highlights and reading journal stay on your device. No account or desktop installation is required.

**Install the signed `Interleaf-1.0.0.apk` from the release assets.** The AAB is for distribution tooling. If you already use a debug build, back up your library before switching.

## Reader updates

Night mode now uses pure black. Reading controls overlay the page so more text fits without shifting when controls appear. Arabic dialogs fit narrow screens. Android verifies imported EPUBs against their content hash.

For native EPUBs of 16 MiB or larger, the reader now loads individual byte ranges when reopening a book. The Android 15 emulator reopened a 299 MiB test book across four cold launches. Settings has more descriptive spoken controls. Arabic journal exports and quote cards now use localized labels and alignment.

## Try it

- Use **Library → Add manually → Scan ISBN** to fill the ISBN from the live camera without taking a photo.
- On a wide screen, choose **Aa → Page layout** for automatic, one-page or two-page reading. The reader adapts when the window narrows.
- Start with a sample or import a DRM-free EPUB. Tap the page for reading controls.
- Use Discover to search Open Library. Saving a result adds metadata only.
- Expand Today’s reading to open the calendar, set an annual hours goal or export CSV totals.
- Open Settings to customize the theme, home screen and reader font, or test notifications.

## Before switching from a debug build

The release uses a different signing certificate. Android cannot update the debug installation in place. Export a library backup to a safe location outside the app and verify it before removing any installation. Uninstalling deletes local data. Backups exclude reading time, settings and custom fonts.

## Updates

The signed GitHub APK checks for stable releases on unmetered connections. **Settings → App updates** provides manual checks and an automatic update switch. Android may ask you to allow Interleaf as an installation source or confirm the installation. On supported Android 12 and later devices, a verified update can install when you put Interleaf in the background from Home. Keep the same signing identity for updates.

## Known limitations

Performance on large illustrated books varies by device. Android battery management can delay reminders. The Galaxy A52s and Tab S7 FE were tested on Android 14. Full-app spoken navigation remains unverified. Automatic installation passed an isolated Android 15 test with a simulated release feed. A public version-to-version upgrade still needs verification.

APK signing certificate SHA-256

`08a59f6cb11eeeb99812e4b4bfd779b09aaec81804523fb4a86c11b7a56ca2fc`
