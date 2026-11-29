/**
 * Goalie guard movement and the directional catch.
 *   npx tsx src/sim/goalieCatchCheck.ts
 */
import * as THREE from 'three';
import type { InputIntent } from '../game/types';
import { defaultTunables } from '../ui/DevPanel';
import { classifyCatchAim } from './catchAim';
import { Simulation } from './Simulation';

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

function quiet(sim: Simulation): void {
  sim.kickoffLock = 0;
  sim.tunables.camRecenter = false;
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
}

export function runGoalieCatchChecks(): void {
  if (classifyCatchAim(0, 0) !== 'centre') fail('a centred aim should catch in front');
  if (classifyCatchAim(0, 0.8) !== 'high') fail('looking up should catch high');
  if (classifyCatchAim(0, -0.8) !== 'low') fail('looking down should catch low');
  if (classifyCatchAim(0.8, 0.1) !== 'right') fail('looking right should catch right');
  if (classifyCatchAim(-0.8, 0.1) !== 'left') fail('looking left should catch left');
  if (classifyCatchAim(0.2, 0.2, 0.34) !== 'centre') fail('the deadzone should keep a small aim centred');

  const defaults = defaultTunables();
  if (defaults.goalieGuardSpeed !== 1) fail('guard speed should start at 1');
  if (!(defaults.catchSwipeTime > 0) || !(defaults.catchGizmoTime > 0)) fail('catch timing defaults missing');

  const sim = new Simulation(defaultTunables());
  quiet(sim);
  const human = sim.getHuman();
  const guard = blank();
  guard.strafe = true;
  guard.move.set(0, 0, 1);
  for (let i = 0; i < 20; i++) sim.step(1 / 60, guard);
  if (human.velocity.z < 1) fail(`W while guarding did not swim forward (${human.velocity.z.toFixed(2)})`);
  if (Math.abs(human.velocity.y) > human.velocity.z * 0.35) {
    fail(`W while guarding rose instead (${human.velocity.y.toFixed(2)})`);
  }
  human.velocity.set(0, 0, 0);
  human.hasBall = true;
  sim.ball.possession = 'held';
  sim.ball.ownerId = human.id;
  const rise = blank();
  rise.strafe = true;
  rise.up = 1;
  for (let i = 0; i < 16; i++) sim.step(1 / 60, rise);
  if (human.velocity.y < 1) fail(`R while guarding with the ball did not rise (${human.velocity.y.toFixed(2)})`);
  human.velocity.set(0, 0, 0);
  const sink = blank();
  sink.up = -1;
  for (let i = 0; i < 16; i++) sim.step(1 / 60, sink);
  if (human.velocity.y > -1) fail(`F did not sink (${human.velocity.y.toFixed(2)})`);
  human.hasBall = false;
  sim.ball.possession = 'free';
  sim.ball.ownerId = null;
  human.velocity.set(0, 0, 0);
  const side = blank();
  side.strafe = true;
  side.move.set(1, 0, 0);
  for (let i = 0; i < 20; i++) sim.step(1 / 60, side);
  if (human.velocity.x > -0.4) fail(`D while guarding was not sideways (${human.velocity.x.toFixed(2)})`);
  if (Math.abs(human.velocity.y) > Math.abs(human.velocity.x) * 0.35) {
    fail('D while guarding climbed');
  }

  const aim = new Simulation(defaultTunables());
  quiet(aim);
  const held = blank();
  held.strafe = true;
  aim.step(1 / 60, held);
  aim.pitch = 0.9;
  aim.noteLookEdit();
  aim.step(1 / 60, held);
  if (classifyCatchAim(aim.catchAimX, aim.catchAimY, aim.tunables.catchAimDeadzone) !== 'high') {
    fail('a pitched guard did not aim high');
  }
  aim.pitch = 0;
  aim.yaw = 0.9;
  aim.noteLookEdit();
  aim.step(1 / 60, held);
  if (classifyCatchAim(aim.catchAimX, aim.catchAimY, aim.tunables.catchAimDeadzone) !== 'right') {
    fail(`yawing off the guard heading did not aim right (${aim.catchAimX.toFixed(2)}, ${aim.catchAimY.toFixed(2)})`);
  }

  const grab = new Simulation(defaultTunables());
  quiet(grab);
  const swimmer = grab.getHuman();
  grab.ball.possession = 'free';
  grab.ball.ownerId = null;
  grab.ball.claimLock = 0;
  grab.ball.velocity.set(0, 0, 0);
  grab.ball.position.set(0, 0.2, 1.15);
  const press = blank();
  press.claim = true;
  grab.step(1 / 60, press);
  if (swimmer.swipe < 0.5) fail('a grab did not swipe');
  if (!swimmer.hasBall) fail('the grab missed a ball in front');
  if (grab.catchPop <= 0) fail('a catch did not start the bubble');

  const miss = new Simulation(defaultTunables());
  quiet(miss);
  miss.ball.possession = 'free';
  miss.ball.ownerId = null;
  miss.ball.claimLock = 0;
  miss.ball.velocity.set(0, 0, 0);
  miss.ball.position.set(0, 0, -3);
  const whiff = blank();
  whiff.claim = true;
  miss.step(1 / 60, whiff);
  if (miss.getHuman().hasBall) fail('a grab behind the swimmer connected');
  if (miss.getHuman().swipe < 0.5) fail('a missed grab did not swipe');
}

runGoalieCatchChecks();
console.log('goalie catch checks passed');
