import type * as THREE from 'three';

/** Character Forge clip that can replace the procedural overhand. */
export const THROW_OVERHAND_CLIP = 'throw_overhand';
/** Character Forge clip that can replace the procedural dropkick. */
export const KICK_DROP_CLIP = 'kick_drop';

/**
 * A named clip on the body, when the wardrobe has one. Missing names stay on
 * the procedural pose so a later Forge clip can drop in without a code change.
 */
export function actionClip(
  clips: Record<string, THREE.AnimationClip> | undefined,
  name: string,
): THREE.AnimationClip | null {
  return clips?.[name] ?? null;
}
