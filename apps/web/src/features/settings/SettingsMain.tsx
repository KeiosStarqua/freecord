import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { CommunityAvatar } from '@freecord/ui/freecord/avatar'
import { Icon } from '../../shared/Icon.tsx'
import { useController } from '../../shared/controller-context.tsx'
import { bytesLength } from '../home/model.ts'
import { DISCOVER_CATEGORIES, DISCOVER_CATEGORY_LABELS } from '../discover/model.ts'
import {
  parseTags,
  sameSettings,
  settingsFromSpace,
  validateCommunitySettings,
  type CommunitySettingsForm,
  type PreserveStatus,
} from './model.ts'
import { SETTINGS_SECTIONS } from './SettingsSide.tsx'

const FIELD =
  'w-full rounded-2xl border border-border bg-rail px-12 py-10 text-base font-normal text-text transition-colors hover:border-purple focus:border-accent focus:outline-none'
const PRIMARY =
  'rounded-xl bg-purple px-14 py-9 text-md font-medium text-white transition-colors hover:bg-accent hover:text-bg disabled:opacity-disabled'
const SECONDARY =
  'rounded-xl border border-border px-12 py-9 text-md font-medium text-body transition-colors hover:border-purple hover:text-text disabled:opacity-disabled'

const CATEGORY_OPTIONS = DISCOVER_CATEGORIES.map((c) => [c, DISCOVER_CATEGORY_LABELS[c]] as [string, string])

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section
      id={'settings-' + id}
      aria-labelledby={'settings-' + id + '-title'}
      className="scroll-mt-16 border-b border-border pb-28 last:border-b-0 last:pb-0"
    >
      <div className="mb-16">
        <h2 id={'settings-' + id + '-title'} className="text-xl font-semibold tracking-tight text-text">
          {title}
        </h2>
        <p className="mt-6 max-w-[620px] text-md leading-content text-sub">{description}</p>
      </div>
      <div className="flex flex-col gap-18">{children}</div>
    </section>
  )
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  counter,
  children,
  className = '',
}: {
  label: ReactNode
  htmlFor: string
  hint?: ReactNode
  error?: string
  counter?: { text: string; over?: boolean }
  children: ReactNode
  className?: string
}) {
  return (
    <div className={'flex min-w-0 flex-col gap-6 ' + className}>
      <div className="flex items-baseline justify-between gap-10">
        <label htmlFor={htmlFor} className="block text-md font-semibold leading-base text-body">
          {label}
        </label>
        {counter ? (
          <span
            className={`flex-none text-sm tabular-nums ${counter.over ? 'text-red' : 'text-sub'}`}
            aria-live="polite"
          >
            {counter.text}
          </span>
        ) : null}
      </div>
      {children}
      {error ? (
        <p role="alert" className="text-sm leading-base text-red">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm leading-base text-sub">{hint}</p>
      ) : null}
    </div>
  )
}

function ToggleRow({
  name,
  label,
  description,
  checked,
  onChange,
  disabled = false,
  badge,
}: {
  name: string
  label: string
  description: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  badge?: ReactNode
}) {
  return (
    <label
      className={`flex flex-row items-start justify-between gap-16 rounded-3xl border border-border bg-surface px-16 py-14 ${
        disabled ? 'cursor-default opacity-disabled' : 'cursor-pointer transition-colors hover:border-purple'
      }`}
    >
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-8 text-md font-semibold text-text">
          {label}
          {badge}
        </span>
        <span className="mt-3 block max-w-[560px] text-sm leading-content text-sub">{description}</span>
      </span>
      <span className="relative mt-2 inline-flex flex-none">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
        />
        <span
          aria-hidden="true"
          className="relative block h-[24px] w-[42px] rounded-full bg-field transition-colors after:absolute after:left-[3px] after:top-[3px] after:h-[18px] after:w-[18px] after:rounded-full after:bg-sub after:transition-transform after:content-[''] peer-checked:bg-purple peer-checked:after:translate-x-[18px] peer-checked:after:bg-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
        />
      </span>
    </label>
  )
}

function PreserveDetails({ status }: { status: PreserveStatus }) {
  const last = status.last_check
  if (!last) {
    return (
      <div className="flex items-center gap-8 rounded-2xl border border-border bg-rail px-14 py-12 text-md text-sub">
        <Icon name="Clock" size={16} />
        Not checked yet.
      </div>
    )
  }
  const when = new Date(last.at)
  const whenLabel = Number.isFinite(when.getTime()) ? when.toLocaleString() : 'Unknown time'
  const repaired = Array.isArray(last.repaired) ? last.repaired.length : 0
  const failed = Array.isArray(last.failed) ? last.failed.length : 0
  const stats: { label: string; value: number; tone: string }[] = [
    { label: 'Available', value: last.available ?? 0, tone: last.available > 0 ? 'text-green' : 'text-sub' },
    { label: 'Missing', value: last.missing ?? 0, tone: last.missing > 0 ? 'text-red' : 'text-sub' },
    { label: 'Corrupt', value: last.corrupt ?? 0, tone: last.corrupt > 0 ? 'text-red' : 'text-sub' },
    { label: 'Changed', value: last.changed ?? 0, tone: last.changed > 0 ? 'text-body' : 'text-sub' },
    { label: 'Repaired', value: repaired, tone: repaired > 0 ? 'text-green' : 'text-sub' },
    { label: 'Failed', value: failed, tone: failed > 0 ? 'text-red' : 'text-sub' },
  ]
  return (
    <div className="rounded-3xl border border-border bg-rail px-16 py-14">
      <div className="flex flex-wrap items-center justify-between gap-8">
        <span className="flex items-center gap-6 text-md font-semibold text-body">
          <Icon name="History" size={16} />
          Last check
        </span>
        <time
          className="text-sm text-sub"
          dateTime={Number.isFinite(when.getTime()) ? when.toISOString() : undefined}
        >
          {whenLabel}
        </time>
      </div>
      <dl className="mt-12 grid grid-cols-3 gap-x-12 gap-y-12 compact:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col gap-2">
            <dt className="text-sm text-sub">{s.label}</dt>
            <dd className={`m-0 text-2xl font-semibold tabular-nums ${s.tone}`}>{s.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** #chat content for the Community settings page. */
export function SettingsMain() {
  const c = useController()
  const scrollRef = useRef<HTMLDivElement>(null)
  const status = c.settingsPreserveStatus
  const statusLoading = c.settingsPreserveLoading || (!status && c.settings)
  const [form, setForm] = useState<CommunitySettingsForm>(() =>
    settingsFromSpace(c.m?.space, c.m?.config?.max_message_size, null),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!status || statusLoading) return
    setForm((prev) => (prev.preserve === null ? { ...prev, preserve: !!status.enabled } : prev))
  }, [status, statusLoading])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let frame = 0
    const sync = () => {
      frame = 0
      const rootTop = el.getBoundingClientRect().top
      let active: string = SETTINGS_SECTIONS[0].id
      for (const s of SETTINGS_SECTIONS) {
        const node = document.getElementById('settings-' + s.id)
        if (node && node.getBoundingClientRect().top - rootTop <= 140) active = s.id
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) active = SETTINGS_SECTIONS[SETTINGS_SECTIONS.length - 1].id
      if (active !== c.settingsSection) c.setSettingsSection(active)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync)
    }
    sync()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      el.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [c])

  const space = c.m?.space
  const baseline = settingsFromSpace(space, c.m?.config?.max_message_size, status ? !!status.enabled : null)
  const dirty = !saving && !sameSettings(form, baseline)
  const descBytes = bytesLength(form.description.trim())
  const tags = parseTags(form.tags)

  const update = <K extends keyof CommunitySettingsForm>(key: K, value: CommunitySettingsForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setError('')
    const field = String(key)
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const discard = () => {
    setForm(settingsFromSpace(space, c.m?.config?.max_message_size, status ? !!status.enabled : null))
    setErrors({})
    setError('')
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    const found = validateCommunitySettings(form)
    if (Object.keys(found).length) {
      setErrors(found)
      const first = ['name', 'description', 'language', 'size'].find((k) => found[k])
      if (first) document.getElementById('settings-' + first)?.focus()
      return
    }
    setSaving(true)
    setError('')
    try {
      await c.saveCommunitySettings({
        name: form.name,
        rules: form.rules,
        description: form.description,
        openJoin: form.openJoin,
        category: form.category,
        tags: form.tags,
        language: form.language,
        listed: form.listed,
        requests: form.requests,
        size: form.size,
        preserve: form.preserve,
      })
      const nextStatus = c.settingsPreserveStatus
      setForm(
        settingsFromSpace(c.m?.space, c.m?.config?.max_message_size, nextStatus ? !!nextStatus.enabled : form.preserve),
      )
      setErrors({})
    } catch (err: any) {
      setError(err?.message || String(err))
    } finally {
      setSaving(false)
    }
  }

  if (!c.m) return null
  const publicBadge = form.openJoin ? (
    <span className="rounded-full bg-green px-8 py-2 text-xs font-semibold text-bg">Public</span>
  ) : (
    <span className="rounded-full bg-field px-8 py-2 text-xs font-semibold text-sub">Private</span>
  )

  return (
    <div id="settings-page" ref={scrollRef} className="h-full overflow-y-auto">
      <form
        onSubmit={submit}
        noValidate
        className="mx-auto flex min-h-full w-full max-w-[840px] flex-col px-20 py-20 max-mobile:px-12 max-mobile:py-14"
      >
        <div className="mb-24 flex flex-wrap items-center gap-12">
          <CommunityAvatar seed={c.room} size={48} className="rounded-3xl" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-3xl font-bold tracking-tight text-text">
              {form.name.trim() || space.name || 'Community'}
            </h1>
            <p className="mt-2 text-md text-sub">Changes apply to everyone in this community.</p>
          </div>
          {publicBadge}
        </div>

        <div className="flex flex-col gap-28">
          <Section
            id="general"
            title="General"
            description="How this community appears to members in the channel list and rules dialog."
          >
            <Field label="Name" htmlFor="settings-name" error={errors.name} hint="Shown in the community menu and invites.">
              <input
                id="settings-name"
                name="name"
                type="text"
                value={form.name}
                maxLength={48}
                required
                aria-invalid={!!errors.name}
                onChange={(e) => update('name', e.target.value)}
                className={FIELD}
              />
            </Field>
            <Field
              label="Rules"
              htmlFor="settings-rules"
              hint="Optional. Shown to members from the Community rules menu."
            >
              <textarea
                id="settings-rules"
                name="rules"
                rows={5}
                value={form.rules}
                maxLength={1500}
                onChange={(e) => update('rules', e.target.value)}
                className={`${FIELD} min-h-120 resize-y leading-content`}
              />
            </Field>
          </Section>

          <Section
            id="discover"
            title="Discover listing"
            description="Public communities appear in Discover with a reusable join invite. Anyone can find the community and join instantly."
          >
            <ToggleRow
              name="openJoin"
              label="Public community"
              badge={publicBadge}
              checked={form.openJoin}
              onChange={(v) => update('openJoin', v)}
              description={
                form.openJoin
                  ? 'Listed on Discover; anyone can find it and join instantly. Turning this off hides the community from Discover, rotates access, and makes old join links stop working.'
                  : 'Hidden from Discover. Turn on to list the community so anyone can find it and join instantly; old public join links stop working when you turn this off.'
              }
            />
            <Field
              label="Public description"
              htmlFor="settings-description"
              error={errors.description}
              counter={{ text: `${descBytes} / 280 bytes`, over: descBytes > 280 }}
              hint="Up to 280 bytes. Shown on the community's Discover card."
            >
              <input
                id="settings-description"
                name="description"
                type="text"
                value={form.description}
                maxLength={280}
                aria-invalid={!!errors.description}
                onChange={(e) => update('description', e.target.value)}
                placeholder="What is this community about?"
                className={`${FIELD} placeholder:text-sub`}
              />
            </Field>
            <div className="grid grid-cols-1 gap-18 compact:grid-cols-2">
              <Field label="Discover category" htmlFor="settings-category">
                <select
                  id="settings-category"
                  name="category"
                  value={form.category}
                  onChange={(e) => update('category', e.target.value)}
                  className={FIELD}
                >
                  {CATEGORY_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Language code"
                htmlFor="settings-language"
                error={errors.language}
                hint="Optional · two to eight letters, e.g. en, vi."
              >
                <input
                  id="settings-language"
                  name="language"
                  type="text"
                  value={form.language}
                  maxLength={8}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!!errors.language}
                  onChange={(e) => update('language', e.target.value)}
                  placeholder="en"
                  className={`${FIELD} placeholder:text-sub`}
                />
              </Field>
            </div>
            <Field
              label="Discover tags"
              htmlFor="settings-tags"
              hint="Comma separated · lowercase letters, numbers and hyphens · up to 10 tags."
              counter={{ text: `${tags.length} / 10` }}
            >
              <input
                id="settings-tags"
                name="tags"
                type="text"
                value={form.tags}
                maxLength={240}
                autoComplete="off"
                onChange={(e) => update('tags', e.target.value)}
                placeholder="freenet, builders"
                className={`${FIELD} placeholder:text-sub`}
              />
              <div className="mt-2 flex min-h-24 flex-wrap items-center gap-6" aria-label="Discover tags preview">
                {tags.length ? (
                  tags.map((t) => (
                    <span key={t} className="rounded-full bg-field px-8 py-2 text-sm text-body">
                      {t}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-sub">No tags yet.</span>
                )}
              </div>
            </Field>
          </Section>

          <Section
            id="access"
            title="Access & limits"
            description="Private listing is separate from Public community. Listings are public; applications are encrypted for the owner."
          >
            <div className="flex flex-col gap-10">
              <ToggleRow
                name="listed"
                label="Allow key lookup"
                checked={form.listed}
                onChange={(v) => update('listed', v)}
                description="People who know the community key can find it and apply to join."
              />
              <ToggleRow
                name="requests"
                label="Accept applications"
                checked={form.requests}
                onChange={(v) => update('requests', v)}
                description="Accept membership applications in the Community menu. Applications are encrypted for the owner."
              />
            </div>
            <Field
              label="Message size limit"
              htmlFor="settings-size"
              error={errors.size}
              hint="1,000–64,000 bytes. The message size setting applies to this client."
            >
              <div className="flex max-w-[320px] items-center gap-8">
                <input
                  id="settings-size"
                  name="size"
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  max={64000}
                  step={500}
                  value={form.size}
                  aria-invalid={!!errors.size}
                  onChange={(e) => update('size', e.target.value)}
                  className={FIELD}
                />
                <span className="flex-none text-md text-sub" aria-hidden="true">
                  bytes
                </span>
              </div>
            </Field>
          </Section>

          <Section
            id="history"
            title="History preservation"
            description="Periodically checks and keeps local copies of this community's history while this node is running."
          >
            <ToggleRow
              name="preserve"
              label="Preserve channel history on this node"
              badge={<span className="rounded-full bg-field px-8 py-2 text-xs font-semibold text-sub">Opt-in</span>}
              checked={!!form.preserve}
              disabled={form.preserve === null || statusLoading}
              onChange={(v) => update('preserve', v)}
              description="Requires Background permission from the node. Does not guarantee data stays on the network forever."
            />
            {statusLoading ? (
              <div
                role="status"
                className="flex items-center gap-10 rounded-3xl border border-border bg-rail px-16 py-14 text-md text-sub"
              >
                <span
                  className="h-18 w-18 flex-none animate-spin rounded-full border-2 border-border border-t-accent"
                  aria-hidden="true"
                />
                Checking preservation status…
              </div>
            ) : status ? (
              <div className="flex flex-col gap-12">
                {form.preserve ? <PreserveDetails status={status} /> : null}
                {!status.delegate ? (
                  <div className="flex items-start gap-10 rounded-3xl border border-border bg-field px-16 py-14 text-md leading-content text-body">
                    <Icon name="TriangleAlert" size={18} />
                    <p>Background preservation is unavailable on this node; local backup and manual refresh still work.</p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Section>
        </div>

        <div className="flex-1" aria-hidden="true" />
        <div className="sticky bottom-0 z-10 -mx-20 mt-28 border-t border-border bg-bg px-20 py-14 max-mobile:-mx-12 max-mobile:px-12 max-mobile:pb-24">
          <div className="flex flex-wrap items-center justify-between gap-12">
            <div className="min-w-0 flex-1">
              {error ? (
                <p id="settings-save-state" role="alert" className="text-md leading-base text-red">
                  {error}
                </p>
              ) : (
                <p
                  id="settings-save-state"
                  role="status"
                  aria-live="polite"
                  className={`text-md ${dirty ? 'text-body' : 'text-sub'}`}
                >
                  {saving ? 'Saving changes on Freenet…' : dirty ? 'Unsaved changes' : 'All changes saved'}
                </p>
              )}
            </div>
            <div className="flex items-center gap-10">
              <button type="button" className={SECONDARY} onClick={discard} disabled={!dirty || saving}>
                Discard
              </button>
              <button
                type="submit"
                className={PRIMARY}
                disabled={!dirty || saving}
                data-loading={saving || undefined}
                aria-busy={saving || undefined}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
