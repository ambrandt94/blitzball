/**
 * Procedural throw poses for the swimmer rig. Targets are in the swimmer
 * group's space for a right-handed throw: -X is the throw side, +Z is forward,
 * +Y is up. A left-handed throw mirrors X and the chest yaw.
 *
 * `release` below 0 is the live windup. 0..1 plays the snap, the follow-through,
 * then eases the pose weight back to the swim or tread clip.
 */

export interface ThrowSample {
  handX: number;
  handY: number;
  handZ: number;
  offX: number;
  offY: number;
  offZ: number;
  poleX: number;
  poleY: number;
  poleZ: number;
  chestYaw: number;
  /** Positive pitches the chest forward. */
  lean: number;
  armWeight: number;
  offWeight: number;
  palmX: number;
  palmY: number;
  palmZ: number;
}

/** Limbs snapped in, before the arm leaves the body. */
const BRACE = { x: -0.14, y: 0.26, z: 0.16 };
const BRACE_OFF = { x: 0.14, y: 0.26, z: 0.14 };
const BRACE_POLE = { x: -0.35, y: 0.2, z: 0.05 };
/** Ball behind the head, free arm reaching forward, back arched. */
const COCK = { x: -0.04, y: 0.66, z: -0.46 };
const COCK_OFF = { x: 0.2, y: 0.34, z: 0.68 };
const COCK_POLE = { x: -0.12, y: 0.95, z: -0.9 };
/** Forward lunge, throwing arm held toward the target. This is the release pose. */
const LUNGE = { x: -0.02, y: 0.3, z: 0.74 };
const LUNGE_OFF = { x: 0.18, y: 0.24, z: 0.58 };
const LUNGE_POLE = { x: -0.08, y: 0.2, z: 0.88 };
const FOLLOW = { x: 0.16, y: 0.16, z: 0.82 };
const FOLLOW_OFF = { x: 0.22, y: 0.18, z: 0.28 };
const FOLLOW_POLE = { x: 0.1, y: -0.05, z: 0.78 };
const PASS_PUSH = { x: -0.08, y: 0.28, z: 0.58 };
const PASS_OFF = { x: 0.16, y: 0.22, z: 0.34 };
const PASS_POLE = { x: -0.2, y: 0.35, z: 0.45 };

/** Where the overhand clock is the cocked pose, before the lunge. */
export const OVERHAND_COCK = 0.52;
/** The lunge is the end of the wind-up and the frame the ball leaves. */
export const OVERHAND_RELEASE = 1;

interface V3 {
  x: number;
  y: number;
  z: number;
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function smooth(t: number): number {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerp3(a: V3, b: V3, t: number): V3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

function addCurve(hand: V3, curveRight: number, curveUp: number, amount: number): V3 {
  return {
    x: hand.x - curveRight * 0.08 * amount,
    y: hand.y + curveUp * 0.07 * amount,
    z: hand.z + curveRight * 0.03 * amount,
  };
}

/** Soft throws are short. A full shot uses the long end of the follow-through. */
export function throwPoseSeconds(power: number, pass = false): number {
  const p = clamp01(power);
  return pass ? 0.25 + 0.1 * p : 0.25 + 0.2 * p;
}

interface OverhandFrame {
  hand: V3;
  off: V3;
  pole: V3;
  yaw: number;
  lean: number;
  offWeight: number;
}

/** Brace, cock behind the head, then the lunge. `clock` is 0..1 across the wind-up. */
export function overhandFrame(clock: number, pass: boolean): OverhandFrame {
  const t = clamp01(clock);
  const braceEnd = 0.14;
  const cockAt = OVERHAND_COCK;
  let hand: V3;
  let off: V3;
  let pole: V3;
  let yaw: number;
  let lean: number;
  let offWeight: number;
  if (pass) {
    const u = smooth(t);
    hand = lerp3(BRACE, PASS_PUSH, u);
    off = lerp3(BRACE_OFF, PASS_OFF, u);
    pole = lerp3(BRACE_POLE, PASS_POLE, u);
    yaw = lerp(-0.04, -0.12, u);
    lean = lerp(0.04, 0.08, u);
    offWeight = 0.2;
  } else if (t < braceEnd) {
    hand = BRACE;
    off = BRACE_OFF;
    pole = BRACE_POLE;
    yaw = -0.04;
    lean = 0.06;
    offWeight = 0.9;
  } else if (t < cockAt) {
    const u = smooth((t - braceEnd) / (cockAt - braceEnd));
    hand = lerp3(BRACE, COCK, u);
    off = lerp3(BRACE_OFF, COCK_OFF, u);
    pole = lerp3(BRACE_POLE, COCK_POLE, u);
    yaw = lerp(-0.04, -0.48, u);
    lean = lerp(0.06, -0.42, u);
    offWeight = 1;
  } else {
    const u = smooth((t - cockAt) / (1 - cockAt));
    hand = lerp3(COCK, LUNGE, u);
    off = lerp3(COCK_OFF, LUNGE_OFF, u);
    pole = lerp3(COCK_POLE, LUNGE_POLE, u);
    yaw = lerp(-0.48, 0.16, u);
    lean = lerp(-0.42, 0.48, u);
    offWeight = 0.95;
  }
  return { hand, off, pole, yaw, lean, offWeight };
}

/**
 * `release` < 0 is the wind-up. `clock` is 0 at the brace and 1 on the lunge.
 * Otherwise `release` is how far the follow-through has played, 0 on the lunge
 * and 1 back in the stroke. Shot power does not change the wind-up shape.
 */
export function sampleThrowPose(
  power: number,
  release: number,
  pass: boolean,
  curveRight: number,
  curveUp: number,
  throwRight: boolean,
  clock = power,
): ThrowSample {
  const shaped = smooth(clamp01(power));
  const cr = Math.max(-1, Math.min(1, curveRight));
  const cu = Math.max(-1, Math.min(1, curveUp));
  const curveAmount = pass ? 0.25 : 0.35 + 0.65 * shaped;
  const frame = overhandFrame(release < 0 ? clock : OVERHAND_RELEASE, pass);

  let hand = frame.hand;
  let off = frame.off;
  let pole = frame.pole;
  let yaw = frame.yaw;
  let lean = frame.lean;
  let armWeight = 1;
  let offWeight = frame.offWeight;

  if (release >= 0) {
    const t = clamp01(release);
    const followEnd = 0.72;
    if (t < followEnd) {
      const u = smooth(t / followEnd);
      const reach = lerp3(LUNGE, FOLLOW, pass ? u * 0.35 : u);
      hand = lerp3(frame.hand, reach, u);
      off = lerp3(frame.off, FOLLOW_OFF, u);
      pole = lerp3(frame.pole, FOLLOW_POLE, u);
      yaw = lerp(frame.yaw, pass ? 0.08 : 0.28, u);
      lean = lerp(frame.lean, pass ? 0.1 : 0.22, u);
    } else {
      const u = smooth((t - followEnd) / (1 - followEnd));
      hand = pass ? lerp3(PASS_PUSH, FOLLOW, 0.35) : FOLLOW;
      off = FOLLOW_OFF;
      pole = FOLLOW_POLE;
      yaw = pass ? 0.08 : 0.28;
      lean = pass ? 0.1 : 0.22;
      armWeight = 1 - u;
      offWeight *= armWeight;
    }
  }

  hand = addCurve(hand, cr, cu, curveAmount);
  pole = {
    x: pole.x - cr * 0.22,
    y: pole.y + cu * 0.18,
    z: pole.z,
  };
  const palm = {
    x: -0.92 - cr * 0.5,
    y: 0.18 + cu * 0.62,
    z: 0.24 + cu * 0.12,
  };
  const palmLen = Math.hypot(palm.x, palm.y, palm.z) || 1;
  const sign = throwRight ? 1 : -1;

  return {
    handX: hand.x * sign,
    handY: hand.y,
    handZ: hand.z,
    offX: off.x * sign,
    offY: off.y,
    offZ: off.z,
    poleX: pole.x * sign,
    poleY: pole.y,
    poleZ: pole.z,
    chestYaw: yaw * sign,
    lean,
    armWeight,
    offWeight: offWeight * armWeight,
    palmX: (palm.x / palmLen) * sign,
    palmY: palm.y / palmLen,
    palmZ: palm.z / palmLen,
  };
}
