export function Brand({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="brand-leaf" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="8"
        strokeLinejoin="round"
        d="M12 91C-7 4 64 30 89 8Q96 53 81 66L54 89Q32 86 12 91ZM54 89V73Q54 66 62 66H81"
      />
      <path d="M9 89Q22 56 70 34Q34 58 16 91Z" />
    </svg>
  )
}
