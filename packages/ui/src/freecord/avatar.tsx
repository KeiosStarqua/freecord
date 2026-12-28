import { color, face } from './avatar-art'

/** Profile avatar: one of eight illustrations. `index` is resolved by the app (status avatar or hash of the key). */
export function Avatar({ id, name, index, size = 40 }: { id: string; name: string; index: number; size?: number }) {
  return (
    <button
      type="button"
      className="avatar"
      style={{ '--size': `${size}px` } as React.CSSProperties}
      data-act="person"
      data-id={id}
      aria-label={`View ${name}`}
      dangerouslySetInnerHTML={{ __html: face(index) }}
    />
  )
}
export { color as avatarColors }
