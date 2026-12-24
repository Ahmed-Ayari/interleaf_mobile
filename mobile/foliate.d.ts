declare module 'foliate-js/view.js' {
  export function makeBook(
    file: File
  ): Promise<{
    metadata: Record<string, unknown>
    getCover(): Promise<Blob | null>
    destroy(): void
  }>
}
