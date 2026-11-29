/**
 * Last minute of camera telemetry. Idle until recording starts: the ring
 * buffer is allocated on start and dropped after the file downloads.
 */

export const CAM_LOG_SECONDS = 60;

export type Vec3 = [number, number, number];

export interface CamFrame {
  t: number;
  dt: number;
  mouse: [number, number];
  pointerLock: boolean;
  keys: string[];
  lmb: boolean;
  rmb: boolean;
  yaw: number;
  pitch: number;
  /** Rendered camera quaternion, xyzw. */
  quat: [number, number, number, number];
  /** Rendered camera euler in YXZ order, radians. */
  euler: Vec3;
  camPos: Vec3;
  camFwd: Vec3;
  camUp: Vec3;
  roll: number;
  /** Boom the picture asked for, and the boom after the chase ease. */
  boomPos: Vec3;
  boomEased: Vec3;
  /** Screen up before and after the backwards rebuild. */
  upBefore: Vec3;
  upAfter: Vec3;
  upRebuilt: boolean;
  limitClimb: boolean;
  /** 1 for R or Space, -1 for F or Ctrl. Both cancel to 0. */
  rise: number;
  /** Chase, the held Tab orbit, or the ease back to chase or ball cam. */
  camMode: 'chase' | 'orbit' | 'return';
  action: string;
  throwPhase: number;
  kickPhase: number;
  swimFwd: Vec3;
  swimUp: Vec3;
  swimVel: Vec3;
  ballCam: boolean;
  ballCamLive: boolean;
  holding: boolean;
  guard: boolean;
  leaveSphere: boolean;
  outside: boolean;
  boom: number;
  events?: string[];
  mark?: string;
}

export interface CamLogFile {
  version: 1;
  startedAt: string;
  stoppedAt: string;
  seconds: number;
  frames: CamFrame[];
  marks: { t: number; label: string }[];
}

/** Radians. 0 when `up` matches world up projected off the view. */
export function cameraRoll(forward: Vec3, up: Vec3, world: Vec3): number {
  const along = forward[0] * world[0] + forward[1] * world[1] + forward[2] * world[2];
  let hx = world[0] - forward[0] * along;
  let hy = world[1] - forward[1] * along;
  let hz = world[2] - forward[2] * along;
  const h2 = hx * hx + hy * hy + hz * hz;
  if (h2 < 1e-8) return 0;
  const inv = 1 / Math.sqrt(h2);
  hx *= inv;
  hy *= inv;
  hz *= inv;
  const rx = hy * forward[2] - hz * forward[1];
  const ry = hz * forward[0] - hx * forward[2];
  const rz = hx * forward[1] - hy * forward[0];
  const r2 = rx * rx + ry * ry + rz * rz;
  if (r2 < 1e-8) return 0;
  const rinv = 1 / Math.sqrt(r2);
  const side = up[0] * rx * rinv + up[1] * ry * rinv + up[2] * rz * rinv;
  const lift = up[0] * hx + up[1] * hy + up[2] * hz;
  return Math.atan2(side, lift);
}

/** 1 when R or Space is held, -1 when F or Ctrl is held. Holding both cancels. */
export function loggedRise(keys: readonly string[]): number {
  const rising = keys.includes('KeyR') || keys.includes('Space');
  const sinking = keys.includes('KeyF') || keys.some((code) => code.startsWith('Control'));
  return (rising ? 1 : 0) - (sinking ? 1 : 0);
}

export function camLogFilename(when = new Date()): string {
  return `blitzball-camlog-${when.toISOString().replace(/[:.]/g, '-')}.json`;
}

export class CameraLog {
  recording = false;
  private frames: CamFrame[] = [];
  private start = 0;
  private origin = 0;
  private pending: string[] = [];
  private pendingMark = false;
  private startedAt = '';

  toggle(): boolean {
    if (this.recording) {
      this.recording = false;
      return false;
    }
    this.frames = [];
    this.start = 0;
    this.pending = [];
    this.pendingMark = false;
    this.origin = performance.now() / 1000;
    this.startedAt = new Date().toISOString();
    this.recording = true;
    return true;
  }

  /** Ignored unless a recording is open. Duplicate kinds in one frame collapse. */
  note(kind: string): void {
    if (!this.recording || this.pending.includes(kind)) return;
    this.pending.push(kind);
  }

  /** Stamp the next captured frame. Ignored when nothing is recording. */
  mark(label = 'glitch'): void {
    if (!this.recording) return;
    this.pendingMark = true;
    this.pendingLabel = label;
  }

  private pendingLabel = 'glitch';

  capture(frame: CamFrame): void {
    if (!this.recording) return;
    if (this.pending.length) {
      frame.events = this.pending;
      this.pending = [];
    }
    if (this.pendingMark) {
      frame.mark = this.pendingLabel;
      this.pendingMark = false;
    }
    const prev = this.frames.length > this.start ? this.frames[this.frames.length - 1] : null;
    if (prev) {
      const yawJump = Math.abs(wrapPi(frame.yaw - prev.yaw));
      const rollJump = Math.abs(wrapPi(frame.roll - prev.roll));
      const viewJump = vecAngle(prev.camFwd, frame.camFwd) > VIEW_JUMP || vecAngle(prev.camUp, frame.camUp) > VIEW_JUMP;
      if (yawJump > 1.2 || rollJump > 0.5 || viewJump) {
        const extra = frame.events ? [...frame.events] : [];
        if (yawJump > 1.2) extra.push('yaw-jump');
        if (rollJump > 0.5) extra.push('roll-jump');
        if (viewJump) extra.push('view-jump');
        frame.events = extra;
      }
    }
    this.frames.push(frame);
    const cutoff = frame.t - CAM_LOG_SECONDS;
    while (this.start < this.frames.length - 1 && this.frames[this.start]!.t < cutoff) this.start += 1;
    if (this.start > 2048) {
      this.frames.splice(0, this.start);
      this.start = 0;
    }
  }

  liveFrames(): CamFrame[] {
    return this.frames.slice(this.start);
  }

  toJSON(): CamLogFile {
    const frames = this.liveFrames();
    const marks = frames.filter((frame) => frame.mark).map((frame) => ({ t: frame.t, label: frame.mark! }));
    const stoppedAt = new Date().toISOString();
    return {
      version: 1,
      startedAt: this.startedAt || stoppedAt,
      stoppedAt,
      seconds: frames.length ? frames[frames.length - 1]!.t - frames[0]!.t : 0,
      frames,
      marks,
    };
  }

  download(save: (filename: string, text: string) => void = downloadJson): void {
    const file = this.toJSON();
    save(camLogFilename(), JSON.stringify(file));
    this.frames = [];
    this.start = 0;
    this.pending = [];
  }

  now(): number {
    return performance.now() / 1000 - this.origin;
  }
}

/** A rendered forward or up step larger than this is tagged `view-jump`. */
export const VIEW_JUMP = (8 * Math.PI) / 180;

export function vecAngle(a: Vec3, b: Vec3): number {
  const al = Math.hypot(a[0], a[1], a[2]);
  const bl = Math.hypot(b[0], b[1], b[2]);
  if (al < 1e-8 || bl < 1e-8) return 0;
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (al * bl);
  return Math.acos(Math.max(-1, Math.min(1, dot)));
}

/** YXZ euler, matching Three's camera euler order. */
export function quatToEulerYXZ(x: number, y: number, z: number, w: number): Vec3 {
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * x + y * z))));
  const yaw = Math.atan2(2 * (w * y - z * x), 1 - 2 * (x * x + y * y));
  const roll = Math.atan2(2 * (w * z - x * y), 1 - 2 * (x * x + z * z));
  return [pitch, yaw, roll];
}

function wrapPi(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function downloadJson(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
