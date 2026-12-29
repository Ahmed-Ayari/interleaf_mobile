import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('shared', { recursive: true })
for (const name of ['epubContent.ts', 'foliate.ts'])
  copyFileSync('../src/renderer/src/lib/' + name, 'shared/' + name)
mkdirSync('.cache/public', { recursive: true })
for (const name of ['interleaf.png', 'third-party.txt'])
  copyFileSync('public/' + name, '.cache/public/' + name)
