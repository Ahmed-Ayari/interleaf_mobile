import type { Plugin } from 'vite'
// The reader opens EPUB only; foliate's other formats (PDF, MOBI, comics, FB2) stay out of the app.
const UNUSED_FOLIATE_FORMATS = [
  './pdf.js',
  './mobi.js',
  './comic-book.js',
  './fb2.js',
  './vendor/fflate.js'
]
const STUB = '\0foliate-unused-format'
function epubOnly(): Plugin {
  return {
    name: 'interleaf-epub-only',
    enforce: 'pre',
    resolveId(source, importer) {
      const fromFoliate = importer?.split('\\').join('/').includes('/foliate-js/')
      return fromFoliate && UNUSED_FOLIATE_FORMATS.includes(source) ? STUB : null
    },
    load(id) {
      return id === STUB ? 'export {}' : null
    },
    // foliate allows scripts in book frames only to work around a WebKit bug; Chromium does not need it.
    transform(code, id) {
      // Dev ids carry a query such as `?v=1a2b`.
      const path = id.split('?')[0].split('\\').join('/')
      if (!/\/foliate-js\/(paginator|fixed-layout)\.js$/.test(path)) return null
      const sandbox = "'allow-same-origin allow-scripts'"
      if (!code.includes(sandbox)) {
        throw new Error(
          `foliate-js changed how ${path} sandboxes book frames; review before building.`
        )
      }
      // Back can be pressed before the first chapter creates a paginator view.
      if (path.endsWith('/paginator.js')) {
        // Keep Foliate's own drag/RTL logic. Hook its single snap animation for both
        // arrow presses and gestures. Fail loudly if the pinned implementation changes.
        const scroll =
          /return animate\(\s*element\[scrollProp\], offset, 300, easeOutQuad,\s*x => element\[scrollProp\] = x,\s*\)\.then\(\(\) => \{/
        if (!scroll.test(code)) throw new Error('Review the Foliate page turn hook')
        code = code.replace(
          scroll,
          `return this.interleafTurn(
          element[scrollProp], offset, x => element[scrollProp] = x
        ).then(() => {
          if (!this.isConnected || !this.#view) return`
        )
        // Empty boundary pages only exist while Foliate loads the adjacent
        // chapter. Never publish them as the user's saved reading position.
        code = code.replace(
          '#afterScroll(reason) {',
          `#afterScroll(reason) {
          if (!this.scrolled && (reason === 'snap' || reason === 'page') &&
              (this.page <= 0 || this.page >= this.pages - 1)) return`
        )
        // Avoid scrolling through the blank spacer at chapter boundaries.
        code = code
          .replace(
            'async #scrollToPage(page, reason, smooth) {',
            `async #scrollToPage(page, reason, smooth) {
          if (this.interleafChapter && (reason==='page'||reason==='snap') && (page<=0 || page>=this.pages-1)) return`
          )
          .replace(
            'async #goTo({ index, anchor, select}) {',
            `async #goTo(target) {
          if(this.interleafChapter && this.#locked && target.index!==this.#index && !this.scrolled){
            const dir=(target.index>this.#index?1:-1)*(this.#rtl?-1:1)
            return this.interleafChapter(dir,()=>this.#loadTarget(target))
          }
          return this.#loadTarget(target)
        }
        async #loadTarget({ index, anchor, select}) {`
          )
        if (!code.includes('#loadTarget(target)'))
          throw new Error('Review the Foliate chapter hook')
        // Ignore accidental taps and avoid competing snaps during a page turn.
        code = code
          .replace(
            /(this|doc)\.addEventListener\('touchend', this\.#onTouchEnd\.bind\(this\)\)/g,
            "$&; $1.addEventListener('touchcancel', () => { if(this.#touchScrolled) { this.#touchScrolled=false; this.snap(0,0) } })"
          )
          .replace('#onTouchEnd() {', '#onTouchEnd() { if (!this.#touchScrolled) return;')
          .replace('if (state.pinched) return', 'if (this.#locked || state.pinched) return')
          .replace(
            "this.#scrollToPage(page, 'snap').then",
            "if (this.#locked) return; this.#locked = true; this.#scrollToPage(page, 'snap').then"
          )
          .replace(
            /\}\)\s*\}\s*#onTouchStart\(e\)/,
            '}).finally(() => { this.#locked = false }) } #onTouchStart(e)'
          )
          .replace(
            'if (shouldGo) await this.#goTo',
            'if (shouldGo && this.isConnected) await this.#goTo'
          )
          .replace('if (dir) return this.#goTo', 'if (dir && this.isConnected) return this.#goTo')
        if (!code.includes('finally(() => { this.#locked = false })'))
          throw new Error('Review the Foliate gesture lock')
        code = code.replace(
          "if (shouldGo || !this.hasAttribute('animated')) await wait(100)",
          "if (!this.hasAttribute('animated')) await wait(100)"
        )
        code = code.replaceAll('this.#view.destroy()', 'this.#view?.destroy()')
      }
      return code.split(sandbox).join("'allow-same-origin'")
    }
  }
}

export default {
  publicDir: '.cache/public',
  plugins: [epubOnly()],
  optimizeDeps: { exclude: ['foliate-js'] }
}
