import { t } from './preferences'
import { useRef } from 'react'
import { Search, X } from 'lucide-react'

type Props = {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  submit?: 'Search' | 'Find'
  busy?: boolean
}

export function SearchField({ label, placeholder, value, onChange, submit, busy }: Props) {
  const field = useRef<HTMLInputElement>(null)
  function clear() {
    onChange('')
    field.current?.focus()
  }
  return (
    <div className="search-field">
      {!submit && <Search size={19} aria-hidden />}
      <input
        ref={field}
        type="search"
        aria-label={t(label)}
        placeholder={t(placeholder)}
        value={value}
        enterKeyHint={submit ? 'search' : 'done'}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            e.stopPropagation()
            clear()
          }
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (submit && (!value.trim() || busy)) return
            if (submit) e.currentTarget.form?.requestSubmit()
            field.current?.blur()
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="clear-field"
          aria-label={t('Clear')}
          onPointerDown={(e) => e.preventDefault()}
          onClick={clear}
        >
          <X size={18} />
        </button>
      )}
      {submit && (
        <button
          type="submit"
          className="search-action"
          aria-label={t(submit)}
          disabled={busy || !value.trim()}
        >
          {submit === 'Find' ? <Search size={19} /> : t(submit)}
        </button>
      )}
    </div>
  )
}
