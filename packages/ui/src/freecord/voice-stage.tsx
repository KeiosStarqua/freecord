import { useEffect, useRef } from 'react'
import { IconButton } from './primitives'

export type VoiceParticipant = {
  key: string
  name: string
  status: string
  stream: MediaStream | null
  volume: number
  self: boolean
}

export type VoiceView = {
  active: boolean
  listen: boolean
  muted: boolean
  deaf: boolean
  hand: boolean
  ptt: boolean
  held: boolean
  participants: VoiceParticipant[]
}

export const emptyVoiceView: VoiceView = {
  active: false,
  listen: false,
  muted: false,
  deaf: false,
  hand: false,
  ptt: false,
  held: false,
  participants: [],
}

function PeerVideo({
  item,
  deaf,
  onVolume,
  onFullscreenError,
}: {
  item: VoiceParticipant
  deaf: boolean
  onVolume: (key: string, volume: number) => void
  onFullscreenError: (err: unknown) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const volume = item.volume
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.srcObject = item.stream
    v.muted = item.self || deaf
    if (!item.self) {
      v.volume = volume
      v.ondblclick = () => v.requestFullscreen().catch(onFullscreenError)
    }
    v.play().catch(() => {
      v.controls = true
    })
  }, [item.stream, item.self, item.key, deaf, volume, onFullscreenError])
  return (
    <figure>
      <video ref={videoRef} autoPlay playsInline muted />
      <figcaption>{`${item.name} · ${item.status}`}</figcaption>
      {!item.self && (
        <input
          type="range"
          min="0"
          max="1"
          step=".05"
          defaultValue={volume}
          title="Participant volume"
          onInput={(e) => {
            const value = Number(e.currentTarget.value)
            if (videoRef.current) videoRef.current.volume = value
            onVolume(item.key, value)
          }}
        />
      )}
    </figure>
  )
}

/** Voice/stage call stage + control bar. Pure: state comes from props (Voice.snapshot()). */
export function VoiceStage({
  view,
  onVolume,
  onFullscreenError,
}: {
  view: VoiceView
  onVolume: (key: string, volume: number) => void
  onFullscreenError: (err: unknown) => void
}) {
  if (!view.active) return null
  return (
    <>
      <div className="stage">
        {view.participants.map((p) => (
          <PeerVideo key={p.key} item={p} deaf={view.deaf} onVolume={onVolume} onFullscreenError={onFullscreenError} />
        ))}
      </div>
      <div className="controls">
        {view.listen ? (
          <IconButton act="hand" icon="Hand" label="Raise or lower hand" className={view.hand ? 'selected' : undefined} />
        ) : (
          <>
            <IconButton act="mic" icon={view.muted ? 'MicOff' : 'Mic'} label="Toggle mic" />
            <IconButton act="camera" icon="Video" label="Camera" />
            <IconButton act="share" icon="MonitorUp" label="Share screen" />
            <IconButton
              act="ptt"
              icon="Keyboard"
              label="Push to talk · Hold V"
              className={[view.ptt && 'selected', view.held && 'speaking'].filter(Boolean).join(' ') || undefined}
            />
            <IconButton act="soundboard" icon="Music" label="Soundboard" />
          </>
        )}
        <IconButton act="deaf" icon={view.deaf ? 'HeadphoneOff' : 'Headphones'} label="Deafen" />
        <IconButton act="hangup" icon="PhoneOff" label="Disconnect" className="danger" />
      </div>
    </>
  )
}
