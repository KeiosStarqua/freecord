import { color, communityFace, face } from './avatar-art'
import { useAct } from './primitives'

/** Auto-generated profile avatar seeded by the person's key; `index` picks a variation. */
export function Avatar({ id, name, index, size = 40 }: { id: string; name: string; index: number; size?: number }) {
  const bind = useAct()
  return (
    <button
      type="button"
      className="avatar"
      style={{ '--size': `${size}px` } as React.CSSProperties}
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
