import { createContext, useContext, useState } from 'react'
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react'
import { cn } from '@freecord/ui/lib/utils'
import { iconPath } from './icons'

export type ActionDispatch = (act: string, id: string, el: HTMLElement | null) => unknown
const ActionContext = createContext<ActionDispatch>(() => {})
export const ActionProvider = ActionContext.Provider

export type ActProps = {
  'data-act': string
  'data-id'?: string
  'data-react': true
  'data-loading'?: true
  'aria-busy'?: true
  onClick: (e: MouseEvent<HTMLElement>) => void
}

/** Returns props that route a button click through the React action handler (keeping data-act for tests/a11y). */
export function useAct() {
  const dispatch = useContext(ActionContext)
  const [pending, setPending] = useState<Record<string, number>>({})
  return (op: string, id = ''): ActProps => {
    const key = op + '\0' + id
    const busy = (pending[key] ?? 0) > 0
    return {
      'data-act': op,
      ...(id ? { 'data-id': id } : {}),
      'data-react': true,
      ...(busy ? { 'data-loading': true as const, 'aria-busy': true as const } : {}),
      onClick: (e: MouseEvent<HTMLElement>) => {
        e.preventDefault()
        if (busy) return
        const result = dispatch(op, id, e.currentTarget as HTMLElement)
        if (!result || typeof (result as PromiseLike<unknown>).then !== 'function') return
        setPending((p) => ({ ...p, [key]: (p[key] ?? 0) + 1 }))
        const settle = () =>
          setPending((p) => {
            const next = { ...p }
            const left = (next[key] ?? 0) - 1
            if (left > 0) next[key] = left
            else delete next[key]
            return next
          })
        Promise.resolve(result).then(settle, settle)
      },
    }
  }
}
export function useActionDispatch(): ActionDispatch {
  return useContext(ActionContext)
}

/** Lucide icon from the embedded set (`icons.ts`). */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: iconPath(name) }}
    />
  )
}

type Btn = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'>

/** Icon-only button. `act`/`id` become `data-act`/`data-id` and dispatch through the React action context. */
export function IconButton({ act, icon, label, id = '', className, size = 18, ...rest }: Btn & {
  act: string
  icon: string
  label: string
  id?: string
  size?: number
}) {
  const bind = useAct()
  const action = bind(act, id)
  return (
    <button
      type="button"
      className={cn('ic', className)}
      title={label}
      aria-label={label}
      {...action}
      {...rest}
      disabled={rest.disabled || !!action['data-loading']}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}

/** Text button with optional leading icon. */
export function ActionButton({ act, label, icon = '', id = '', className, children, ...rest }: Btn & {
  act: string
  label?: ReactNode
  icon?: string
  id?: string
  children?: ReactNode
}) {
  const bind = useAct()
  const action = bind(act, id)
  return (
    <button
      type="button"
      className={className}
      {...action}
      {...rest}
      disabled={rest.disabled || !!action['data-loading']}
    >
      {icon ? <Icon name={icon} size={17} /> : null}
      {label}
      {children}
    </button>
  )
}

export function Empty({ icon, head, info = '' }: { icon: string; head: string; info?: string }) {
  return (
    <div className="empty">
      <Icon name={icon} size={32} />
      <h3>{head}</h3>
      <p>{info}</p>
    </div>
  )
}

/* ---- form fields: uncontrolled, read via FormData by `name` ---- */

export function TextField({ label, name, value = '', max = 48, type = 'text', required = true }: {
  label: ReactNode
  name: string
  value?: string | number
  max?: number
  type?: string
  required?: boolean
}) {
  return (
    <label>
      {label}
      <input type={type} name={name} defaultValue={value} maxLength={max} required={required} />
    </label>
  )
}

export function AreaField({ label, name, value = '', max = 1000, required = true }: {
  label: ReactNode
  name: string
  value?: string
  max?: number
  required?: boolean
}) {
  return (
    <label>
      {label}
      <textarea name={name} rows={3} maxLength={max} required={required} defaultValue={value} />
    </label>
  )
}

export function CheckField({ label, name, checked = false }: { label: ReactNode; name: string; checked?: boolean }) {
  return (
    <label className="row">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  )
}

export function SelectField({ label, name, options, value }: {
  label: ReactNode
  name: string
  options: [string, string][]
  value?: string | number
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value == null ? undefined : String(value)}>
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Vertical list of action buttons (menus built from [act, label, icon, id, class] tuples). */
export function IconList({ items }: { items: [string, string, string?, string?, string?][] }) {
  return (
    <div className="list">
      {items.map(([act, label, icon, id, cls], i) => (
        <ActionButton key={i} act={act} label={label} icon={icon} id={id} className={cls} />
      ))}
    </div>
  )
}

function EyeToggle({ shown, what, onToggle }: { shown: boolean; what: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="ic secret-toggle"
      aria-pressed={shown}
      aria-label={`${shown ? 'Hide' : 'Show'} ${what}`}
      title={shown ? 'Hide' : 'Show'}
      onClick={onToggle}
    >
      <Icon name={shown ? 'EyeOff' : 'Eye'} size={17} />
    </button>
  )
}

/** Secret input (recovery phrase, passphrase): hidden by default with a show/hide toggle. */
export function SecretField({ label, name, required = true, max = 1000, hint = '' }: {
  label: string
  name: string
  required?: boolean
  max?: number
  hint?: string
}) {
  const [shown, setShown] = useState(false)
  return (
    <label>
      {label}
      <span className="secret">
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
        <EyeToggle shown={shown} what={label} onToggle={() => setShown((s) => !s)} />
      </span>
      {hint ? <small>{hint}</small> : null}
    </label>
  )
}

/** 24-word recovery phrase grid, masked by default. */
export function SecretWords({ phrase, label = 'recovery phrase' }: { phrase: string; label?: string }) {
  const [shown, setShown] = useState(false)
  const words = String(phrase).split(' ')
  return (
    <div className={cn('secret secret-words', shown && 'shown')}>
      <EyeToggle shown={shown} what={label} onToggle={() => setShown((s) => !s)} />
      <div className="recovery-words" role="group" aria-label={label}>
        {words.map((w, i) => (
          <span key={i}>
            <small>{i + 1}</small>
            <b>{w}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
