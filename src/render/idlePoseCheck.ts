/**
 * Resting swimmers must not sit in the bind pose. Run with:
 *   npx tsx src/render/idlePoseCheck.ts
 */
import * as THREE from 'three';
import { defaultTunables } from '../ui/DevPanel';
import { Simulation } from '../sim/Simulation';
import type { PlayerState } from '../game/types';
import {
  resolveIdleClip,
  spring1,
  stepRestPose,
  updateSwimmerRig,
  type SwimmerRig,
} from './swimmerModel';

function fail(message: string): never {
  throw new Error(message);
}

function quatDelta(a: THREE.Quaternion, b: THREE.Quaternion): number {
  return 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
}

const BIND = new THREE.Quaternion();

function bent(axis: THREE.Vector3, angle: number): number[] {
  const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  return [q.x, q.y, q.z, q.w, q.x, q.y, q.z, q.w];
}

function armTrack(name: string, angle: number): THREE.QuaternionKeyframeTrack {
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0, 1], bent(new THREE.Vector3(1, 0, 0), angle));
}

function resolveChecks(): void {
  const tread = new THREE.AnimationClip('Tread', 1, [armTrack('UpperArm_R', 0.9)]);
  const standing = new THREE.AnimationClip('Idle', 1, [armTrack('UpperArm_R', 0.2)]);
  const floatClip = new THREE.AnimationClip('float', 1, [armTrack('UpperArm_R', 1.2)]);
  if (resolveIdleClip({ Tread: tread, Idle: standing }, tread) !== tread) {
    fail('standing Idle was chosen as the rest loop');
  }
  if (resolveIdleClip({ Tread: tread, Idle: standing, float: floatClip }, tread) !== floatClip) {
    fail('a float clip did not become the rest loop');
  }
  const titled = new THREE.AnimationClip('Float', 1, [armTrack('UpperArm_R', 1.1)]);
  if (resolveIdleClip({ Tread: tread, Float: titled }, tread) !== titled) {
    fail('Float was ignored');
  }
  if (resolveIdleClip({ Idle: standing }, null) !== null) fail('land Idle was used when Tread was missing');
  if (resolveIdleClip({}, null) !== null) fail('missing clips did not resolve to null');
}

function bone(name: string, y: number, x = 0): THREE.Bone {
  const joint = new THREE.Bone();
  joint.name = name;
  joint.position.set(x, y, 0);
  return joint;
}

function restRig(idleSeparate: boolean): { group: THREE.Group; rig: SwimmerRig; upper: THREE.Bone } {
  const group = new THREE.Group();
  const model = new THREE.Group();
  const root = new THREE.Bone();
  root.name = 'Root';
  const trans = bone('Trans', 0);
  const spine = bone('Spine', 0.15);
  const chest = bone('Chest', 0.16);
  const neck = bone('Neck', 0.1);
  const head = bone('Head', 0.1);
  const upperL = bone('UpperArm_L', 0.08, 0.18);
  const lowerL = bone('LowerArm_L', -0.26);
  const handL = bone('Hand_L', -0.22);
  const upperR = bone('UpperArm_R', 0.08, -0.18);
  const lowerR = bone('LowerArm_R', -0.26);
  const handR = bone('Hand_R', -0.22);
  const hips = bone('Hips', -0.08);
  const thighL = bone('Thigh_L', -0.16, 0.08);
  const thighR = bone('Thigh_R', -0.16, -0.08);
  root.add(trans);
  trans.add(spine, hips);
  spine.add(chest);
  chest.add(neck, upperL, upperR);
  neck.add(head);
  upperL.add(lowerL);
  lowerL.add(handL);
  upperR.add(lowerR);
  lowerR.add(handR);
  hips.add(thighL, thighR);
  model.add(root);
  group.add(model);

  const names = ['Chest', 'Spine', 'Head', 'UpperArm_L', 'UpperArm_R', 'Thigh_L', 'Thigh_R'];
  const treadClip = new THREE.AnimationClip('Tread', 1, names.map((name) => armTrack(name, 0.9)));
  const swimClip = new THREE.AnimationClip('Swim', 1, names.map((name) => armTrack(name, 1.4)));
  const floatClip = new THREE.AnimationClip('float', 1, names.map((name) => armTrack(name, 1.15)));
  const mixer = new THREE.AnimationMixer(root);
  mixer.stopAllAction();
  const swim = mixer.clipAction(swimClip);
  const tread = mixer.clipAction(treadClip);
  const idle = idleSeparate ? mixer.clipAction(floatClip) : null;
  for (const action of [swim, tread, idle]) {
    if (!action) continue;
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
  }
  tread.setEffectiveWeight(1);
  swim.setEffectiveWeight(0);
  if (idle) idle.setEffectiveWeight(0);
  mixer.update(0);

  const rig: SwimmerRig = {
    model,
    mixer,
    swim,
    tread,
    idle,
    spine,
    chest,
    upperL,
    lowerL,
    handL,
    upperR,
    lowerR,
    handR,
    palmSocket: null,
    hips,
    thighL,
    thighR,
    head,
    neck,
    lenUpperL: lowerL.position.length(),
    lenLowerL: handL.position.length(),
    lenUpperR: lowerR.position.length(),
    lenLowerR: handR.position.length(),
    swimWeight: 0,
    catchBlend: 0,
    holdBlend: 0,
    throwShown: 0,
    curveRightShown: 0,
    curveUpShown: 0,
    speedSwim: 0,
    aimPosture: 0,
    posed: [],
    hasClip: false,
    aimSpring: spring1(),
    wIdle: spring1(),
    wTread: spring1(1),
    wSwim: spring1(),
    stroke: spring1(),
    catchSpring: spring1(),
    holdSpring: spring1(),
    throwSpring: spring1(),
    curveRightSpring: spring1(),
    curveUpSpring: spring1(),
    kickSpring: spring1(),
    burstSpring: spring1(),
    bankSpring: spring1(),
    pitchSpring: spring1(),
    headYaw: spring1(),
    headPitch: spring1(),
    armLag: spring1(),
    legLag: spring1(),
    prevFacing: new THREE.Vector3(),
    throwOverhand: null,
    kickDrop: null,
  };
  return { group, rig, upper: upperR };
}

function freshSim(): { sim: Simulation; human: PlayerState } {
  const sim = new Simulation(defaultTunables());
  sim.kickoffLock = 0;
  sim.setSoloOpponent(false);
  for (const player of sim.players) {
    if (player.id !== sim.humanId) player.active = false;
  }
  const human = sim.getHuman();
  human.position.set(0, 0, 0);
  human.velocity.set(0, 0, 0);
  human.facing.set(0, 0, 1);
  human.up.set(0, 1, 0);
  human.actionPose = 'none';
  human.hasBall = false;
  human.staggerTime = 0;
  sim.goalCelebrate = 0;
  return { sim, human };
}

function assertPosed(label: string, upper: THREE.Bone): void {
  const gap = quatDelta(upper.quaternion, BIND);
  if (gap < 0.4) fail(`${label} left the arm in the bind pose (${gap.toFixed(2)} rad)`);
}

function poseStates(): void {
  const { group, rig, upper } = restRig(true);
  if (!rig.idle) fail('Float did not get its own rest action');
  const { sim, human } = freshSim();
  const step = (label: string, frames = 20, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) updateSwimmerRig(rig, group, human, sim, dt);
    assertPosed(label, upper);
  };

  human.velocity.set(0, 0, 0);
  step('resting');

  step('pause', 5, 0);

  sim.goalCelebrate = 2;
  human.velocity.set(0, 0, 0);
  step('goal celebration');
  sim.goalCelebrate = 0;

  human.staggerTime = 0.8;
  human.velocity.set(1, 0, 0);
  step('stagger');
  human.staggerTime = 0;
  human.velocity.set(0, 0, 0);

  human.hasBall = true;
  human.actionPose = 'hold';
  sim.ball.possession = 'held';
  sim.ball.ownerId = human.id;
  step('holding the ball');

  rig.mixer.stopAllAction();
  upper.quaternion.identity();
  step('after the mixer was stopped');

  const weights: number[] = [];
  human.actionPose = 'none';
  human.hasBall = false;
  human.velocity.set(0, 0, 0);
  for (let i = 0; i < 10; i++) updateSwimmerRig(rig, group, human, sim, 1 / 60);
  human.velocity.set(0, 0, 16);
  let prev = rig.swim.getEffectiveWeight();
  let prevArm = upper.quaternion.clone();
  for (let i = 0; i < 40; i++) {
    updateSwimmerRig(rig, group, human, sim, 1 / 60);
    assertPosed('swim blend', upper);
    const swimW = rig.swim.getEffectiveWeight();
    const treadW = rig.tread.getEffectiveWeight();
    const idleW = rig.idle?.getEffectiveWeight() ?? 0;
    if (swimW < 0.02 && treadW < 0.02 && idleW < 0.02) fail('swim blend dropped every clip');
    const step = quatDelta(upper.quaternion, prevArm);
    if (step > (8 * Math.PI) / 180) fail(`Float to Swim jumped ${((step * 180) / Math.PI).toFixed(1)}°`);
    prevArm.copy(upper.quaternion);
    weights.push(swimW);
    if (i > 0 && swimW + 0.02 < prev) fail('swim weight fell while speed stayed up');
    prev = swimW;
  }
  if (weights[weights.length - 1]! < 0.55) fail('swim never took over from Float');

  human.velocity.set(0, 0, 0);
  sim.strafing = true;
  let prevTread = rig.tread.getEffectiveWeight();
  for (let i = 0; i < 50; i++) {
    const before = upper.quaternion.clone();
    updateSwimmerRig(rig, group, human, sim, 1 / 60);
    assertPosed('Float to Tread', upper);
    const step = quatDelta(upper.quaternion, before);
    if (step > (8 * Math.PI) / 180) fail(`Float to Tread jumped ${((step * 180) / Math.PI).toFixed(1)}°`);
    const treadW = rig.tread.getEffectiveWeight();
    if (i > 0 && treadW + 0.02 < prevTread) fail('tread weight fell while aiming');
    prevTread = treadW;
  }
  if (rig.tread.getEffectiveWeight() < 0.55) fail('aim never crossed from Float to Tread');
  sim.strafing = false;

  const previewBone = bone('UpperArm_R', 0);
  const root = new THREE.Bone();
  root.add(previewBone);
  const preview = new THREE.AnimationMixer(root);
  stepRestPose(
    {
      mixer: preview,
      clips: {
        Tread: new THREE.AnimationClip('Tread', 1, [armTrack('UpperArm_R', 0.95)]),
        Idle: new THREE.AnimationClip('Idle', 1, [armTrack('UpperArm_R', 0.05)]),
      },
    },
    1 / 60,
  );
  if (quatDelta(previewBone.quaternion, BIND) < 0.4) fail('menu preview left the arm in the bind pose');
}

resolveChecks();
poseStates();
console.log('idle pose checks passed');
