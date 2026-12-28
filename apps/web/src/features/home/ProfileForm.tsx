import type { ReactNode } from 'react'

export function homeProfileForm({ displayName, bio }: { displayName: string; bio: string }): ReactNode {
  return (
    <>
      <label>
        Display name
        <input type="text" name="display_name" defaultValue={displayName} maxLength={80} autoComplete="off" />
      </label>
      <label>
        Bio
        <textarea name="bio" rows={3} defaultValue={bio} maxLength={400} />
      </label>
      <small>Your global profile is shared with people who look up your User ID or chat with you.</small>
    </>
  )
}
