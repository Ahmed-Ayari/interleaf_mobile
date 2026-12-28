# Interleaf for Android 1.0.0 beta

Interleaf is a standalone EPUB reader for Android 7.0 and later. Your library, progress, highlights and reading journal stay on your device. No account or desktop installation is required.

## Reader updates

Night mode now uses pure black. Reading controls overlay the page so more text fits without shifting when controls appear. Arabic dialogs fit narrow screens. Android verifies imported EPUBs against their content hash.

For native EPUBs of 16 MiB or larger, the reader now loads individual byte ranges when reopening a book. The Android 15 emulator reopened a 299 MiB test book across four cold launches. Settings has more descriptive spoken controls. Arabic journal exports and quote cards now use localized labels and alignment.

## Try it

- Install the signed `Interleaf-1.0.0.apk` on Android. The AAB is for distribution tooling.
- Start with a sample or import a DRM-free EPUB. Tap the page for reading controls.
- Use Discover to search Open Library. Saving a result adds metadata only.
- Expand Today’s reading to open the calendar, set an annual hours goal or export CSV totals.
- Open Settings to customize the theme, home screen and reader font, or test notifications.

## Before switching from a debug build

The release uses a different signing certificate. Android cannot update the debug installation in place. Export a library backup to a safe location outside the app and verify it before removing any installation. Uninstalling deletes local data. Backups exclude reading time, settings and custom fonts.

## Beta limitations

Performance on large illustrated books varies by device. Reminder delivery can be delayed by Android battery management. The debug build was tested on a Galaxy A52s running Android 14. A clean signed install on an Android 15 emulator restored an exported debug library, including an EPUB, reading progress and journal entries. The Galaxy A52s passed physical ISBN capture and a spoken TalkBack check in Settings. Other physical devices and full-app spoken navigation remain untested.

APK signing certificate SHA-256

`08a59f6cb11eeeb99812e4b4bfd779b09aaec81804523fb4a86c11b7a56ca2fc`
