import type { ReactNode } from 'react'
import { ActionButton, AreaField, SelectField, TextField } from '@freecord/ui/freecord/primitives'
import { CommunityAvatar } from '@freecord/ui/freecord/avatar'
import { DISCOVER_CATEGORIES, DISCOVER_CATEGORY_LABELS } from './model.ts'

const CATEGORY_OPTIONS: [string, string][] = DISCOVER_CATEGORIES.map((c) => [c, DISCOVER_CATEGORY_LABELS[c]])

/** Form for listing an owned community on Discover (or editing its listing). */
export const discoverPublishForm = ({
  owner,
  name,
  description,
  category,
  tags,
  language,
  open,
}: {
  owner: string
  name: string
  description: string
  category: string
  tags: string
  language: string
  open: boolean
}): ReactNode => (
  <>
    <div className="flex items-center gap-10 rounded-2xl border border-border bg-surface px-12 py-10">
      <CommunityAvatar seed={owner} size={36} className="rounded-2xl" />
      <div className="min-w-0">
        <span className="block truncate text-md font-semibold text-text">{name}</span>
        <span className="block text-sm text-sub">{open ? 'Listed on Discover' : 'Private · not listed'}</span>
      </div>
    </div>
    <AreaField label="Public description" name="description" value={description} max={280} required={false} />
    <SelectField label="Discover category" name="category" value={category} options={CATEGORY_OPTIONS} />
    <TextField label="Discover tags · comma separated" name="tags" value={tags} max={240} required={false} />
    <TextField label="Language code · e.g. en, vi" name="language" value={language} max={8} required={false} />
    <small>
      Public communities appear in Discover with this description, category, tags, language, and a
      reusable join invite. Anyone can find the community and join instantly.
    </small>
    {open ? (
      <ActionButton act="discover-hide" id={owner} label="Hide from Discover" icon="EyeOff" className="danger w-full" />
    ) : null}
  </>
)

export const hideDiscoverForm = (): ReactNode => (
  <p>
    Hidden communities disappear from Discover and their public invite links stop working. Existing members keep
    access. You can make the community public again anytime.
  </p>
)
