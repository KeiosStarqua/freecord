import { useCallback, useSyncExternalStore } from 'react'
import { emptyVoiceView, VoiceStage, type VoiceView } from '@freecord/ui/freecord/voice-stage'
import type { FreecordController } from '../controller.ts'

const noop = () => {}

export function VoiceRegion({ controller }: { controller: FreecordController }) {
  const voice = controller.voice
  const subscribe = useCallback((cb: () => void) => (voice ? voice.subscribe(cb) : noop), [voice])
  const snapshot = useCallback((): VoiceView => (voice ? voice.snapshot() : emptyVoiceView), [voice])
  const view = useSyncExternalStore(subscribe, snapshot, snapshot)
  const onFullscreenError = useCallback((err: unknown) => voice?.notice(String(err)), [voice])
  if (!voice) return null
  return <VoiceStage view={view} onVolume={voice.setVolume} onFullscreenError={onFullscreenError} />
}
