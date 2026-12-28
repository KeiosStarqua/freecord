import { color, face } from './avatar-art'
import { useAct } from './primitives'

/** Profile avatar: one of eight illustrations. `index` is resolved by the app (status avatar or hash of the key). */
export function Avatar({ id, name, index, size = 40 }: { id: string; name: string; index: number; size?: number }) {
  const bind = useAct()
  return (
    <button
      type="button"
      className="avatar"
      style={{ '--size': `${size}px` } as React.CSSProperties}
      aria-label={`View ${name}`}
      {...bind('person', id)}
      dangerouslySetInnerHTML={{ __html: face(index) }}
    />
  )
}
export { color as avatarColors }
