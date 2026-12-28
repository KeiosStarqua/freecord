import { pack } from './model.ts';
import { I } from './icons.ts';
import { btn, esc, nick } from './view.ts';

type VoiceApi = (op: string, args?: any, cache?: boolean) => Promise<any>
type Peer = {
  pc: RTCPeerConnection
  key: string
  sid: string
  stream: MediaStream
  audio?: RTCRtpSender
  video?: RTCRtpSender
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fresh = (s: any) => s && Math.abs(Date.now() - s.at) < 90000;
export class Voice {
  api: VoiceApi;
  notice: (msg: string, bad?: boolean) => void;
  refresh: (force?: boolean) => Promise<void>;
  ice: RTCIceServer[] | undefined;
  peers = new Map<string, Peer>();
  seen = new Set<string>();
  volumes = new Map<string, number>();
  el: HTMLElement;
  last = 0;
  room = '';
  sid: string | null = null;
  c = '';
  hand = false;
  self = '';
  listen = false;
  muted = false;
  deaf = false;
  ptt = false;
  held = false;
  ctx: AudioContext | null = null;
  mix: MediaStreamAudioDestinationNode | null = null;
  input: MediaStream | null = null;
  local!: MediaStream;
  m: any = null;
  updating = false;
  timer: ReturnType<typeof setTimeout> | undefined;
  video: string | null = null;

  constructor(api: VoiceApi, notice: (msg: string, bad?: boolean) => void, refresh: (force?: boolean) => Promise<void>, ice?: RTCIceServer[]) {
    this.api = api;
    this.notice = notice;
    this.refresh = refresh;
    this.ice = ice;
    this.el = document.querySelector('#call') as HTMLElement;
  }
  async ping(end = false): Promise<void> {
    this.last = Date.now();
    await this.api('send', {
      room: this.room,
      text: pack({ k: 'call', sid: this.sid, c: this.c, end, hand: this.hand }),
    });
  }
  async join(m: any, c: any): Promise<void> {
    if (this.sid) await this.leave();
    const listen =
      c.type === 'stage' &&
      !m.admin &&
      !m.space.roles.find((r: any) => r.id === m.space.assign[m.self])?.speak;
    const local = new MediaStream();
    if (!listen) {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      try {
        this.ctx = new AudioContext();
        await this.ctx.resume();
        this.mix = this.ctx.createMediaStreamDestination();
        this.ctx.createMediaStreamSource(input).connect(this.mix);
        this.input = input;
        local.addTrack(this.mix.stream.getAudioTracks()[0]);
      } catch (e) {
        input.getTracks().forEach((t) => t.stop());
        await this.ctx?.close();
        throw e;
      }
    }
    this.ptt = false;
    this.held = false;
    Object.assign(this, {
      room: m.owner,
      self: m.self,
      sid: crypto.randomUUID(),
      c: c.id,
      local,
      m,
      hand: false,
      muted: listen,
      listen,
      deaf: false,
    });
    try {
      this.render();
      await this.ping();
      await this.refresh();
    } catch (e) {
      await this.leave(false);
      throw e;
    }
  }
  async leave(post = true): Promise<void> {
    if (!this.sid) return;
    const bye = post ? this.ping(true).catch(this.notice) : null;
    clearTimeout(this.timer);
    this.sid = null;
    this.local.getTracks().forEach((t) => t.stop());
    this.input?.getTracks().forEach((t) => t.stop());
    this.input = null;
    this.ctx?.close();
    this.ctx = null;
    for (const p of this.peers.values()) p.pc.close();
    this.peers.clear();
    this.seen.clear();
    this.el.replaceChildren();
    await bye;
  }
  async update(m: any, blocked: string[] = []): Promise<void> {
    if (!this.sid || this.room !== m.owner || this.updating) return;
    this.m = m;
    this.updating = true;
    try {
      const active = [...m.sessions.values()].filter(
        (s: any) =>
          s.key !== this.self &&
          !blocked.includes(s.key) &&
          m.byKey.has(s.key) &&
          fresh(s) &&
          s.c === this.c,
      );
      for (const [k, p] of this.peers)
        if (!active.some((s: any) => s.key === k && s.sid === p.sid)) {
          p.pc.close();
          this.peers.delete(k);
          this.render();
        }
      if (!m.space.channels.some((c: any) => c.id === this.c && ['voice', 'stage'].includes(c.type))) {
        await this.leave();
        return;
      }
      if (Date.now() - this.last > 44000) await this.ping();
      for (const s of active.slice(0, 6)) {
        if (this.self < s.key && !this.peers.has(s.key)) {
          const p = this.make(s);
          await this.signal(p, 'offer');
        }
        for (const sig of m.signals) {
          if (
            !this.sid ||
            this.seen.has(sig.token) ||
            sig.from !== s.key ||
            sig.sid !== s.sid ||
            sig.peer !== this.sid ||
            typeof sig.sdp !== 'string'
          )
            continue;
          this.seen.add(sig.token);
          let p = this.peers.get(s.key);
          if (sig.type === 'offer' && this.self > s.key && !p) {
            p = this.make(s, true);
            await p.pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
            // Use the transceivers negotiated by the remote offer. Adding new ones
            // on the answering side would leave both return tracks unnegotiated.
            for (const t of p.pc.getTransceivers()) {
              const kind = t.receiver.track.kind;
              const track = this.local.getTracks().find((x) => x.kind === kind);
              t.direction = 'sendrecv';
              if (track) await t.sender.replaceTrack(track);
              if (kind === 'video') p.video = t.sender
              else p.audio = t.sender;
            }
            await this.signal(p, 'answer');
          } else if (sig.type === 'answer' && p?.pc.signalingState === 'have-local-offer') {
            await p.pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
          }
        }
      }
    } catch (e: any) {
      this.notice('Call · ' + e.message);
    } finally {
      this.updating = false;
    }
  }
  make(s: any, answer = false): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const p: Peer = { pc, key: s.key, sid: s.sid, stream: new MediaStream() };
    this.peers.set(s.key, p);
    if (!answer)
      for (const kind of ['audio', 'video']) {
        const track = this.local.getTracks().find((t) => t.kind === kind);
        const tr = pc.addTransceiver(track || kind, { direction: 'sendrecv' });
        if (kind === 'video') p.video = tr.sender;
        else p.audio = tr.sender;
      }
    pc.ontrack = (e) => {
      p.stream.addTrack(e.track);
      this.render();
    };
    pc.onconnectionstatechange = () => {
      if (this.sid) this.render();
    };
    this.render();
    return p;
  }
  async signal(p: Peer, type: 'offer' | 'answer'): Promise<void> {
    const sid = this.sid,
      pc = p.pc;
    await pc.setLocalDescription(type === 'offer' ? await pc.createOffer() : await pc.createAnswer());
    for (let i = 0; i < 60 && pc.iceGatheringState !== 'complete'; i++) await sleep(100);
    if (!sid || sid !== this.sid || pc.signalingState === 'closed') return;
    const description = pc.localDescription;
    if (!description || !description.sdp.includes('a=candidate:'))
      throw Error('No ICE candidates. Configure a reachable STUN or TURN service and rejoin.');
    await this.api('dm', {
      room: this.room,
      target: p.key,
      text: pack({
        k: 'rtc',
        sid,
        peer: p.sid,
        from: this.self,
        to: p.key,
        type,
        sdp: description.sdp,
      }),
    });
  }
  syncMic(): void {
    this.input
      ?.getAudioTracks()
      .forEach((t) => (t.enabled = !this.muted && !this.deaf && (!this.ptt || this.held)));
  }
  talk(pressed: boolean): void {
    if (!this.sid || !this.ptt || this.held === pressed) return;
    this.held = pressed;
    this.syncMic();
    this.el.querySelector('[data-act=ptt]')?.classList.toggle('speaking', pressed);
  }
  async tone(effect: string): Promise<void> {
    if (!this.ctx || !this.mix || !this.sid || this.listen || this.deaf) return;
    await this.ctx.resume();
    const ctx = this.ctx;
    const melody: Record<string, number[]> = {
      bell: [523, 659, 784],
      drop: [440, 330, 220, 110],
      jingle: [740, 880, 1174, 1480],
      ping: [988, 1318],
    };
    const notes = melody[effect];
    if (!notes) return;
    for (const [i, f] of notes.entries()) {
      const o = ctx.createOscillator(),
        g = ctx.createGain(),
        t = ctx.currentTime + i * 0.115;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g);
      g.connect(this.mix);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.44);
    }
  }
  async control(op: string): Promise<void> {
    if (!this.sid) return;
    if (op === 'hangup') {
      await this.leave();
      await this.refresh();
      return;
    }
    if (op === 'hand') {
      this.hand = !this.hand;
      await this.ping();
    }
    if (op === 'mic' && !this.listen) this.muted = !this.muted;
    if (op === 'deaf') this.deaf = !this.deaf;
    if (op === 'ptt') {
      this.ptt = !this.ptt;
      this.held = false;
      if (this.ptt) this.notice('Hold V outside a text field to talk');
    }
    this.syncMic();
    if (['camera', 'share', 'stop-video'].includes(op) && !this.listen) {
      const prev = this.local.getVideoTracks()[0];
      let next: MediaStreamTrack | null = null;
      if (op !== 'stop-video' && !(prev && this.video === op)) {
        const media =
          op === 'camera'
            ? await navigator.mediaDevices.getUserMedia({ video: true })
            : await navigator.mediaDevices.getDisplayMedia({ video: true });
        next = media.getVideoTracks()[0];
        this.video = op;
        next.onended = () => {
          if (this.local.getVideoTracks()[0] === next) this.control('stop-video').catch(this.notice);
        };
      }
      if (prev) {
        prev.stop();
        this.local.removeTrack(prev);
      }
      if (next) this.local.addTrack(next);
      await Promise.all([...this.peers.values()].map((p) => p.video?.replaceTrack(next)));
    }
    this.render();
  }
  render(): void {
    if (!this.sid) return;
    const vids: { stream: MediaStream; key: string; pc?: RTCPeerConnection }[] = [
      { stream: this.local, key: this.self },
      ...this.peers.values(),
    ];
    this.el.innerHTML = `<div class="stage">${vids.map(({ key, pc }) => `<figure><video autoplay playsinline muted></video><figcaption>${esc(nick(this.m, key))} · ${pc ? esc(pc.connectionState) : this.listen ? 'Listening' : this.muted || this.deaf ? 'Muted' : 'You'}</figcaption></figure>`).join('')}</div><div class="controls">
   ${this.listen ? btn('hand', 'Hand', 'Raise or lower hand', '', this.hand ? 'selected' : '') : btn('mic', this.muted ? 'MicOff' : 'Mic', 'Toggle mic') + btn('camera', 'Video', 'Camera') + btn('share', 'MonitorUp', 'Share screen') + btn('ptt', 'Keyboard', 'Push to talk · Hold V', '', this.ptt ? 'selected' : '') + btn('soundboard', 'Music', 'Soundboard')}
   ${btn('deaf', this.deaf ? 'HeadphoneOff' : 'Headphones', 'Deafen')}${btn('hangup', 'PhoneOff', 'Disconnect', '', 'danger')}</div>`;
    this.el.querySelectorAll('video').forEach((v, i) => {
      v.srcObject = vids[i].stream;
      v.muted = !i || this.deaf;
      if (i) {
        v.volume = this.volumes.get(vids[i].key) ?? 1;
        v.ondblclick = () => v.requestFullscreen().catch(this.notice);
        const range = document.createElement('input');
        Object.assign(range, {
          type: 'range',
          min: '0',
          max: '1',
          step: '.05',
          value: v.volume,
          title: 'Participant volume',
        });
        range.oninput = () => {
          v.volume = Number(range.value);
          this.volumes.set(vids[i].key, v.volume);
        };
        v.parentElement?.append(range);
      }
      v.play().catch(() => {
        v.controls = true;
      });
    });
  }
}
