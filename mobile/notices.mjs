import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8').trim()
const sections = ['Interleaf\n' + read('../LICENSE')]
const packages = JSON.parse(read('package-lock.json')).packages
for (const name of [
  '@capacitor/android',
  '@capacitor/core',
  '@capacitor/app',
  '@capacitor/filesystem',
  '@capacitor/local-notifications',
  '@capacitor/share',
  '@capacitor/synapse',
  '@fontsource/atkinson-hyperlegible',
  '@fontsource/dm-sans',
  '@fontsource/literata',
  '@fontsource/lora',
  '@fontsource/noto-sans-arabic',
  '@noble/hashes',
  '@zxing/library',
  '@zxing/text-encoding',
  'ts-custom-error',
  'tslib',
  'dompurify',
  'foliate-js',
  'pdfjs-dist',
  'idb',
  'lucide-react',
  'marked',
  'react',
  'react-dom',
  'scheduler'
]) {
  const dir = 'node_modules/' + name
  if (!existsSync(dir) && packages[dir]?.optional) continue
  const files = ['CopyrightNotice.txt', 'LICENSE', 'LICENSE.md', 'LICENSE.txt'].filter((file) =>
    existsSync(dir + '/' + file)
  )
  if (!files.length) throw Error('No license for ' + name)
  sections.push(
    name + ' ' + packages[dir].version + '\n' + files.map((f) => read(dir + '/' + f)).join('\n')
  )
}
for (const name of ['zip.js', 'fflate'])
  sections.push(name + '\n' + read('notices/' + name + '.license'))
writeFileSync('public/third-party.txt', sections.join('\n\n--------------------------\n\n') + '\n')
