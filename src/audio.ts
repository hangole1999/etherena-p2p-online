import { data } from './port/runtime.js';
const files = new Map(Object.values(data.sounds).map(s => [s.name, s.file]));
export class OriginalAudio {
  enabled = false;
  private slots = new Map<string, HTMLAudioElement>();
  private report: (state: string) => void;
  constructor(report: (state: string) => void = () => {}) {
    this.report = report;
  }
  reset() {
    for (const a of this.slots.values()) a.pause();
    this.slots.clear();
  }
  set(value: boolean) {
    this.enabled = value;
    if (!value) {
      this.reset();
      this.report('음향 꺼짐');
    }
  }
  resumeMusic(music: {
    name?: string;
    slot?: string;
    volume?: number;
  }) {
    if (music?.name) this.consume([{
      type: 'start',
      ...music,
      loops: 9999
    }]);
  }
  consume(events: any[]) {
    for (const ev of events.splice(0)) {
      const slot = ev.slot ?? 'effect';
      if (ev.type === 'stop') {
        this.slots.get(slot)?.pause();
        this.slots.delete(slot);
        continue;
      }
      if (ev.type === 'volume') {
        const a = this.slots.get(slot);
        if (a) a.volume = Math.max(0, Math.min(1, ev.volume / 100));
        continue;
      }
      if (!this.enabled || !files.has(ev.name)) continue;
      this.slots.get(slot)?.pause();
      const a = new Audio('/original/' + files.get(ev.name));
      this.slots.set(slot, a);
      const active = () => this.slots.get(slot) === a;
      const seek = () => {
        if (active() && Number.isFinite(ev.offset) && ev.offset > 0) a.currentTime = Math.min(ev.offset, Number.isFinite(a.duration) ? a.duration : ev.offset);
      };
      a.volume = Math.max(0, Math.min(1, (ev.volume ?? 100) / 100));
      a.onloadedmetadata = seek;
      let remaining = Math.max(1, Math.floor(ev.loops ?? 1));
      const play = () => {
        void a.play().catch(() => {
          if (active()) this.report('소리 버튼을 눌러 음향을 다시 켜 주세요.');
        });
      };
      a.onplaying = () => {
        if (active()) this.report('소리 재생 중 · ' + ev.name);
      };
      a.onerror = () => {
        if (active()) this.report('소리를 재생하지 못했어요.');
      };
      a.onended = () => {
        if (!active()) return;
        if (--remaining > 0) {
          a.currentTime = 0;
          seek();
          play();
        } else this.slots.delete(slot);
      };
      play();
    }
  }
}
