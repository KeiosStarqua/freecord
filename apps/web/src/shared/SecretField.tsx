import { useState } from 'react'
import { Icon } from './Icon.tsx'

// One component for every secret phrase (recovery phrase, passphrase): hidden by default, with a show/hide toggle.
// Uncontrolled input so dialogs can read it through FormData; `data-secret` keeps the dialog's paste handler
// (password inputs strip newlines) working.
export function SecretField({
  label,
  name,
  required = true,
  max = 1000,
  hint,
}: {
  label: string
  name: string
  required?: boolean
  max?: number
  hint?: string
}) {
  const [shown, setShown] = useState(false)
  const verb = shown ? 'Hide' : 'Show'
  return (
    <label>
      {label}
      <span className={'secret' + (shown ? ' shown' : '')}>
        <input
          type={shown ? 'text' : 'password'}
          name={name}
          data-secret
          maxLength={max}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required={required}
        />
        <button
          type="button"
          className="ic secret-toggle"
          aria-pressed={shown}
          aria-label={`${verb} ${label}`}
          title={verb}
          onClick={() => setShown((s) => !s)}
        >
          <Icon name={shown ? 'EyeOff' : 'Eye'} size={17} />
        </button>
      </span>
      {hint ? <small>{hint}</small> : null}
    </label>
  )
}
