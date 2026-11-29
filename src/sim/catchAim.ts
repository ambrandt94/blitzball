import * as THREE from 'three';

/** Where a guarded catch reaches, relative to the stance the button opened. */
export type CatchDir = 'high' | 'low' | 'left' | 'right' | 'centre';

/**
 * `side` is looking left/right of the stance heading, `lift` is looking up/down.
 * Both are about -1..1. Inside the deadzone the reach stays in front.
 */
export function classifyCatchAim(side: number, lift: number, dead = 0.34): CatchDir {
  const ax = Math.abs(side);
  const ay = Math.abs(lift);
  if (ax < dead && ay < dead) return 'centre';
  if (ay >= ax) return lift >= 0 ? 'high' : 'low';
  return side >= 0 ? 'right' : 'left';
}

/** Camera forward, biased by the guard aim so the mitt reaches that mark. */
export function catchReachDirection(
  forward: THREE.Vector3,
  right: THREE.Vector3,
  worldUp: THREE.Vector3,
  side: number,
  lift: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(forward).addScaledVector(right, side * 0.9).addScaledVector(worldUp, lift * 0.9);
  if (out.lengthSq() < 1e-8) out.copy(forward);
  else out.normalize();
  return out;
}
