// Pure UI mapping for the client-version banner. Turns a Native.compat()
// result ({status:'ok'|'upgrade-available'|'upgrade-required'}) plus the local
// dismiss flag into the pieces the shell needs: visibility, a11y role, a short
// message and whether sending must be blocked. No DOM or React imports, so this
// stays trivially unit-testable by the orchestrator.
export const MESSAGES = {
  'upgrade-available': 'A newer Freecord is available',
  'upgrade-required': 'Update required to keep sending messages',
} as const

export const SEND_BLOCK_MESSAGE = 'Update Freecord to keep sending messages.'

export type CompatStatus = 'ok' | 'upgrade-available' | 'upgrade-required'

export interface CompatBanner {
  visible: boolean
  status: CompatStatus
  role: 'status' | 'alert'
  dismissible: boolean
  blockSend: boolean
  message: string
}

export function compatBanner(status: string, dismissed = false): CompatBanner {
  if (status === 'upgrade-required')
    return {
      visible: true,
      status: 'upgrade-required',
      role: 'alert',
      dismissible: false,
      blockSend: true,
      message: MESSAGES['upgrade-required'],
    }
  if (status === 'upgrade-available')
    return {
      visible: !dismissed,
      status: 'upgrade-available',
      role: 'status',
      dismissible: true,
      blockSend: false,
      message: MESSAGES['upgrade-available'],
    }
  return { visible: false, status: 'ok', role: 'status', dismissible: false, blockSend: false, message: '' }
}
