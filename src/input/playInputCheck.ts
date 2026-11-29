/**
 * Mouse and WASD through InputManager, then the same frame path as Game.
 * Run with the rotation checks, or:
 *   npx tsx src/input/playInputCheck.ts
 */
import * as THREE from 'three';
import { ARENA_RADIUS, PLAYER } from '../game/constants';
import type { InputIntent } from '../game/types';
import { ChaseRig } from '../render/chaseCamera';
import { LOOK_PITCH_LIMIT, lookBasis } from '../sim/math';
import { Simulation } from '../sim/Simulation';
import { defaultTunables } from '../ui/DevPanel';
import { InputManager } from './InputManager';

type Handler = (ev: Event) => void;

interface Emitter {
  addEventListener(type: string, fn: Handler, opts?: unknown): void;
  removeEventListener(type: string, fn: Handler, opts?: unknown): void;
  dispatchEvent(ev: Event): boolean;
}

function emitter(): Emitter {
  const map = new Map<string, Handler[]>();
  return {
    addEventListener(type, fn) {
      const list = map.get(type) ?? [];
      list.push(fn);
      map.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = map.get(type) ?? [];
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
    dispatchEvent(ev) {
      for (const fn of [...(map.get(ev.type) ?? [])]) fn(ev);
      return true;
    },
  };
}

function fire(target: Emitter, type: string, fields: Record<string, unknown> = {}): void {
  const ev = {
    type,
    preventDefault() {},
    stopPropagation() {},
    getCoalescedEvents: () => [],
    ...fields,
  };
  target.dispatchEvent(ev as unknown as Event);
}

function fail(message: string): never {
  throw new Error(message);
}

function blank(): InputIntent {
  return {
    move: new THREE.Vector3(),
    lookDelta: { x: 0, y: 0 },
    up: 0,
    sprint: false,
    strafe: false,
    claim: false,
    drop: false,
    pass: false,
    shoot: false,
    shootHeld: false,
    kick: false,
    kickHeld: false,
    burstPower: false,
    aimCancel: false,
    burst: false,
    tackleHeld: false,
    passHeld: false,
    zoomOut: false,
    zoomTogglePressed: false,
    middleZoomPressed: false,
    resetBall: false,
    level: false,
    ballCamToggle: false,
    toggleDev: false,
    aimRangeDelta: 0,
    callForPass: false,
  };
}

interface Harness {
  input: InputManager;
  canvas: Emitter & { tabIndex: number; focus(): void; requestPointerLock(): void };
  lock(): void;
  mouse(x: number, y: number): void;
  key(code: string, down: boolean): void;
  button(down: boolean): void;
  right(down: boolean): void;
  restore(): void;
}

function mount(): Harness {
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
  };
  const canvas = {
    ...emitter(),
    tabIndex: 0,
    focus() {},
    requestPointerLock() {},
  };
  const win = emitter();
  const doc = {
    ...emitter(),
    pointerLockElement: null as unknown,
    activeElement: null as unknown,
    hidden: false,
    fullscreenElement: null as unknown,
    exitPointerLock() {
      this.pointerLockElement = null;
    },
    getElementById() {
      return null;
    },
  };
  const ElementStub = class {};
  const ButtonStub = class extends ElementStub {};
  Object.assign(globalThis, {
    document: doc,
    window: win,
    HTMLElement: ElementStub,
    HTMLButtonElement: ButtonStub,
  });
  const input = new InputManager(canvas as unknown as HTMLElement);
  return {
    input,
    canvas,
    lock() {
      doc.pointerLockElement = canvas;
      fire(doc, 'pointerlockchange');
    },
    mouse(x, y) {
      fire(doc, 'pointerrawupdate', { movementX: x, movementY: y, target: canvas, currentTarget: canvas });
    },
    key(code, down) {
      fire(win, down ? 'keydown' : 'keyup', { code, repeat: false, ctrlKey: false, target: canvas, currentTarget: win });
    },
    button(down) {
      const target = down ? canvas : win;
      fire(target, down ? 'mousedown' : 'mouseup', { button: 0, target: canvas, currentTarget: target, ctrlKey: false });
    },
    right(down) {
      const target = down ? canvas : win;
      fire(target, down ? 'mousedown' : 'mouseup', { button: 2, target: canvas, currentTarget: target, ctrlKey: false });
    },
    restore() {
      input.dispose();
      Object.assign(globalThis, previous);
    },
  };
}

function freshSim(): Simulation {
  const sim = new Simulation(defaultTunables());
  sim.kickoffLock = 0;
  sim.tunables.camRecenter = false;
  sim.tunables.ballCam = false;
  sim.setSoloOpponent(false);
  for (const player of sim.players) {
    if (player.id !== sim.humanId) player.active = false;
  }
  const human = sim.getHuman();
  human.position.set(0, 0, 0);
  human.velocity.set(0, 0, 0);
  human.facing.set(0, 0, 1);
  human.up.set(0, 1, 0);
  sim.yaw = 0;
  sim.pitch = 0;
  sim.noteLookEdit();
  return sim;
}

function play(sim: Simulation, intent: InputIntent): void {
  sim.armShotAim(intent);
  sim.applyFrameLook(intent, 1 / 60);
  sim.step(1 / 60, intent);
}

function picture(sim: Simulation): { forward: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 } {
  const pose = sim.getCameraPose(blank());
  const chase = new ChaseRig();
  chase.snap(pose.position, pose.target, pose.up);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(chase.quaternion);
  const up = chase.up.clone();
  const right = new THREE.Vector3().crossVectors(forward, up);
  if (right.lengthSq() < 1e-8) fail('picture had no right');
  right.normalize();
  return { forward, right, up };
}

const world = new THREE.Vector3(0, 1, 0);

function assertUpright(sim: Simulation, label: string): void {
  const view = picture(sim);
  if (view.up.dot(world) <= 0) fail(`${label}: camera up left the world (${view.up.dot(world).toFixed(3)})`);
  const human = sim.getHuman();
  const basis = lookBasis(sim.yaw, sim.pitch, false);
  if (human.facing.dot(basis.forward) < 0.98) fail(`${label}: body left the camera facing`);
  if (human.up.dot(basis.up) < 0.98) fail(`${label}: body rolled off the camera`);
  if (Math.abs(sim.pitch) > LOOK_PITCH_LIMIT + 1e-3) fail(`${label}: pitch passed the cap`);
}

function chasedPicture(
  sim: Simulation,
  chase: ChaseRig,
  stiffness: number,
): { forward: THREE.Vector3; up: THREE.Vector3 } {
  const pose = sim.getCameraPose(blank());
  chase.step(pose.position, pose.target, pose.up, stiffness, sim.tunables.camSwivel, 1 / 60);
  return {
    forward: new THREE.Vector3(0, 0, -1).applyQuaternion(chase.quaternion),
    up: chase.up.clone(),
  };
}

/** Hold the ball, sit on the pitch cap, and sweep the mouse sideways. */
function sweepAtCap(sim: Simulation, rig: Harness, mouseY: number, label: string): void {
  const human = sim.getHuman();
  human.hasBall = true;
  sim.ball.possession = 'held';
  sim.ball.ownerId = human.id;
  sim.ball.position.copy(human.position).add(new THREE.Vector3(0.2, 0.3, 0.6));
  sim.tunables.ballCam = false;
  for (let i = 0; i < 36; i++) {
    rig.mouse(0, mouseY);
    play(sim, rig.input.sample(1 / 60));
  }
  if (Math.abs(Math.abs(sim.pitch) - LOOK_PITCH_LIMIT) > 0.03) {
    fail(`${label} pitch sat at ${((sim.pitch * 180) / Math.PI).toFixed(1)}°`);
  }
  for (const stiffness of [0.9, 0.15]) {
    sim.tunables.camStiffness = stiffness;
    const chase = new ChaseRig();
    chasedPicture(sim, chase, stiffness);
    for (const px of [6, 24, 80]) {
      for (let i = 0; i < 16; i++) {
        const before = chasedPicture(sim, chase, stiffness);
        rig.mouse(i % 2 === 0 ? px : -px, Math.sign(mouseY) * 3);
        const intent = rig.input.sample(1 / 60);
        play(sim, intent);
        const after = chasedPicture(sim, chase, stiffness);
        if (after.up.dot(world) <= 0) fail(`${label} camera up flipped on a ${px}px sweep`);
        const turn = before.forward.angleTo(after.forward);
        const explained = Math.hypot(intent.lookDelta.x, intent.lookDelta.y);
        if (turn > explained + (8 * Math.PI) / 180) {
          fail(
            `${label} view jumped ${((turn * 180) / Math.PI).toFixed(1)}° on a ${px}px sweep at stiffness ${stiffness}`,
          );
        }
        const rendered = Math.abs(Math.asin(THREE.MathUtils.clamp(after.forward.dot(world), -1, 1)));
        if (rendered > LOOK_PITCH_LIMIT + 0.04) fail(`${label} rendered pitch passed the cap`);
      }
    }
  }
  human.velocity.set(0, 0, 0);
  rig.key('KeyW', true);
  for (let i = 0; i < 24; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('KeyW', false);
  const speed = human.velocity.length();
  if (speed < 1) fail(`${label} did not swim at the cap`);
  const climb = human.velocity.y / speed;
  const cameraClimb = Math.sin(sim.pitch);
  if (sim.pitch > 0 && climb < Math.max(0.99, cameraClimb + 0.01)) {
    fail(`${label} forward swim did not climb past the camera`);
  }
  if (sim.pitch < 0 && climb > Math.min(-0.99, cameraClimb - 0.01)) {
    fail(`${label} forward swim did not dive past the camera`);
  }
  human.velocity.set(0, 0, 0);
  rig.key('Space', true);
  for (let i = 0; i < 12; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('Space', false);
  if (human.velocity.y < 1) fail(`${label} Space did not rise`);
  human.velocity.set(0, 0, 0);
  rig.key('KeyR', true);
  for (let i = 0; i < 12; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('KeyR', false);
  if (human.velocity.y < 1) fail(`${label} R did not rise while holding the ball`);
  human.velocity.set(0, 0, 0);
  rig.key('KeyF', true);
  for (let i = 0; i < 12; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('KeyF', false);
  if (human.velocity.y > -1) fail(`${label} F did not sink while holding the ball`);
}

export function runPlayInputChecks(): void {
  const rig = mount();
  try {
    rig.lock();
    const sim = freshSim();
    const shell = ARENA_RADIUS - PLAYER.radius - 0.25;
    rig.key('KeyW', true);
    for (let i = 0; i < 48; i++) {
      if (i === 16) sim.getHuman().position.set(shell, 0, 0);
      const before = picture(sim);
      const mouseX = i % 5 === 0 ? 36 : i % 5 === 1 ? -18 : 0;
      const mouseY = i < 28 ? -22 : 16;
      rig.mouse(mouseX, mouseY);
      const intent = rig.input.sample(1 / 60);
      if (intent.move.z <= 0) fail('W did not read as forward');
      play(sim, intent);
      const after = picture(sim);
      if (mouseX > 0) {
        const turned = after.forward.clone().sub(before.forward);
        if (turned.dot(before.right) <= 0.002) fail(`mouse-right turned to screen-left at frame ${i}`);
      }
      assertUpright(sim, `swim frame ${i}`);
      const forward = lookBasis(sim.yaw, sim.pitch, false).forward;
      if (sim.getHuman().velocity.dot(forward) < 0.15) fail(`W left the camera forward at frame ${i}`);
      if (i === 27 && sim.pitch < 1.2) fail('holding mouse-up did not pitch the view up');
    }
    rig.key('KeyW', false);

    rig.mouse(0, 1600);
    play(sim, rig.input.sample(1 / 60));
    assertUpright(sim, 'mouse down through the cap');
    if (sim.pitch > -1.1) fail('mouse-down did not pitch the view down');

    checkBallCamHold();
    checkGrabDoesNotThrow(rig);
    const pole = freshSim();
    sweepAtCap(pole, rig, -28, 'looking up');
    const nadir = freshSim();
    sweepAtCap(nadir, rig, 28, 'looking down');
    checkGuardSwim(freshSim(), rig);
  } finally {
    rig.restore();
  }
}

function checkGuardSwim(sim: Simulation, rig: Harness): void {
  const human = sim.getHuman();
  rig.right(true);
  rig.key('KeyW', true);
  for (let i = 0; i < 16; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('KeyW', false);
  if (human.velocity.z < 1) fail(`W in the guard did not swim forward (${human.velocity.z.toFixed(2)})`);
  if (Math.abs(human.velocity.y) > human.velocity.z * 0.35) fail('W in the guard rose');
  human.hasBall = true;
  sim.ball.possession = 'held';
  sim.ball.ownerId = human.id;
  human.velocity.set(0, 0, 0);
  rig.key('KeyR', true);
  for (let i = 0; i < 12; i++) play(sim, rig.input.sample(1 / 60));
  rig.key('KeyR', false);
  if (human.velocity.y < 1) fail('R did not rise in the guard while holding the ball');
  rig.right(false);
}

function checkBallCamHold(): void {
  const sim = freshSim();
  sim.tunables.ballCam = true;
  sim.ball.position.set(8, 0.4, 0);
  sim.ball.velocity.set(0, 0, 0);
  sim.ball.possession = 'free';
  sim.ball.ownerId = null;
  const start = sim.yaw;
  for (let i = 0; i < 40; i++) play(sim, blank());
  if (Math.abs(sim.yaw - start) < 0.25) fail('ball cam did not turn toward a loose ball');

  const human = sim.getHuman();
  human.hasBall = true;
  sim.ball.possession = 'held';
  sim.ball.ownerId = human.id;
  const side = new THREE.Vector3(0.55, 0.2, 0.45);
  let spin = 0;
  let prev = sim.yaw;
  for (let i = 0; i < 90; i++) {
    const basis = lookBasis(sim.yaw, sim.pitch, false);
    const palm = human.position.clone().addScaledVector(basis.right, side.x).addScaledVector(basis.up, side.y).addScaledVector(basis.forward, side.z);
    sim.setCarryPalm(human.id, palm);
    play(sim, blank());
    let delta = sim.yaw - prev;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    spin += Math.abs(delta);
    prev = sim.yaw;
    assertUpright(sim, 'holding with ball cam saved');
  }
  if (spin > 0.2) fail(`ball cam spun ${((spin * 180) / Math.PI).toFixed(0)}° while the ball was held`);
  if (!sim.tunables.ballCam) fail('holding the ball cleared the ball cam choice');

  human.hasBall = false;
  sim.ball.possession = 'free';
  sim.ball.ownerId = null;
  sim.ball.position.set(-7, 0.2, 1);
  sim.clearCarryPalm(human.id);
  const parked = sim.yaw;
  for (let i = 0; i < 40; i++) play(sim, blank());
  if (Math.abs(sim.yaw - parked) < 0.2) fail('ball cam stayed off after the ball was lost');
  if (!sim.tunables.ballCam) fail('losing the ball did not restore ball cam');
}

function checkGrabDoesNotThrow(rig: Harness): void {
  const sim = freshSim();
  const human = sim.getHuman();
  sim.ball.possession = 'free';
  sim.ball.ownerId = null;
  sim.ball.claimLock = 0;
  sim.ball.velocity.set(0, 0, 0);
  sim.ball.position.set(0, 0.2, 1.15);
  rig.button(true);
  const press = rig.input.sample(1 / 60);
  if (!press.claim || !press.shoot || !press.shootHeld) fail('a locked click did not read as a grab');
  play(sim, press);
  if (!human.hasBall) fail('the input-path click missed the ball');
  for (let i = 0; i < 6; i++) {
    const held = rig.input.sample(1 / 60);
    if (!held.shootHeld) fail('the grab button was released early');
    play(sim, held);
    if (!human.hasBall || sim.shotAim.active) fail('the grab hold started a throw');
  }
  rig.button(false);
  play(sim, rig.input.sample(1 / 60));
  if (!human.hasBall || sim.ball.ownerId !== human.id) fail('releasing the grab click threw the ball');
  rig.button(true);
  const again = rig.input.sample(1 / 60);
  play(sim, again);
  if (!sim.shotAim.active) fail('a later click did not throw');
  rig.button(false);
}
