import { color, communityFace, face } from './avatar-art'
import { useAct } from './primitives'

/** Auto-generated profile avatar seeded by the person's key; `index` picks a variation. */
export function Avatar({
  id,
  name,
  index,
  size = 40,
  interactive = true,
}: {
  id: string
  name: string
  index: number
  size?: number
  interactive?: boolean
}) {
  const bind = useAct()
  const style = { '--size': `${size}px` } as React.CSSProperties
  if (!interactive)
    return (
      <span className="avatar block" style={style} aria-hidden="true" dangerouslySetInnerHTML={{ __html: face(index, id) }} />
    )
  return (
    <button
      type="button"
      className="avatar"
      style={style}
      aria-label={`View ${name}`}
      {...bind('person', id)}
      dangerouslySetInnerHTML={{ __html: face(index, id) }}
    />
  )
}
/** Auto-generated community avatar seeded by the community owner key. */
export function CommunityAvatar({
  seed,
  size = 44,
  className = '',
  style,
}: {
  seed: string
  size?: number
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <span
      className={`block flex-none overflow-hidden ${className}`}
      style={{ width: `${size}px`, height: `${size}px`, ...style }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: communityFace(seed) }}
    />
  )
}
export { color as avatarColors }
