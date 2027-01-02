# Optional offline dictionaries

## English

The data in en-v1.gz is adapted from [Simple English Wiktionary contributors](https://simple.wiktionary.org/wiki/Main_Page) via [Kaikki.org and Wiktextract](https://kaikki.org/dictionary/rawdata.html). The adapted data is distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), separately from the app code. For the authors of an entry, see the history tab of its page on Simple English Wiktionary.

Interleaf normalizes headwords, selects English parts of speech and up to four short distinct glosses, omits examples and media, and compresses the sorted list. This is a basic dictionary and may omit words and senses.

To rebuild, download the [Simple English extract](https://kaikki.org/dictionary/downloads/simple/simple-extract.jsonl.gz) and run `node dictionary-build.mjs path/to/simple.jsonl.gz` from mobile. The v1 input SHA-256 was 79afd871e342db3b87c3f2044ed21efa312e4c4ee006814b57c4cf4536ef70a1. Upstream data changes. For a new pack, use a new file name and pin the printed digest in Dictionary.tsx so old installs can still download their original pack.

The app downloads this file only on request. It is outside the APK and excluded from library backups. Tests serve the actual file locally.

## Arabic and French

The ar-v1.gz and fr-v1.gz packs provide English glosses adapted from [English Wiktionary contributors](https://en.wiktionary.org/), distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) separately from the application. See the history tab of the corresponding headword on English Wiktionary for attribution.

The build normalizes headwords, removes Arabic vowel marks and elongation, skips inflected forms and proper names, and retains up to two short distinct glosses. Source files are Kaikki.org's postprocessed [Arabic](https://kaikki.org/dictionary/Arabic/) and [French](https://kaikki.org/dictionary/French/) extracts. Rebuild with the following commands from mobile.

    node dictionary-build.mjs .cache/Arabic.jsonl ar
    node dictionary-build.mjs .cache/French.jsonl fr

Original JSONL SHA-256 digests

- Arabic (18,075 retained entries) 19eee17681c23b3da039878ee7c970d93b75a339989a17a842f14aa7f44ea236
- French (70,221 retained entries) 9053b1845fb3e045fa1fbe3f749122fa43e21b49bfa741cadd50255ae6ca0126
