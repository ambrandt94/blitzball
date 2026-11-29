import type * as THREE from 'three';

/**
 * Runtime 2.6.0 stores clips under the PascalCase name from the clip JSON.
 * The move ids stay snake_case so a missing kit still means "use the procedural pose".
 */
export const THROW_OVERHAND_CLIP = 'ThrowOverhand';
export const KICK_DROP_CLIP = 'KickDrop';

/** Kit 1.3.0 ThrowOverhand: 1.1 s, release on the right hand. */
export const THROW_OVERHAND_MOVE = { duration: 1.1, release: 0.56667 };
/** Kit 1.3.0 KickDrop: 1.5 s, the ball leaves the hand then meets the right foot. */
export const KICK_DROP_MOVE = { duration: 1.5, drop: 0.3, contact: 0.66667 };

const CLIP_ALIASES: Record<string, string> = {
  throw_overhand: THROW_OVERHAND_CLIP,
  kick_drop: KICK_DROP_CLIP,
};

/**
 * A named clip on the body, when the wardrobe has one. Missing names stay on
 * the procedural pose. `throw_overhand` resolves to `ThrowOverhand`.
 */
export function actionClip(
  clips: Record<string, THREE.AnimationClip> | undefined,
  name: string,
): THREE.AnimationClip | null {
  if (!clips) return null;
  return clips[name] ?? clips[CLIP_ALIASES[name] ?? ''] ?? null;
}
