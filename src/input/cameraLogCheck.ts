/**
 * Camera telemetry ring. Run with:
 *   npx tsx src/input/cameraLogCheck.ts
 */
import type { InputIntent } from '../game/types';
import { CameraLog, CAM_LOG_SECONDS, cameraRoll, camLogFilename, loggedRise, type CamFrame } from './cameraLog';
import { Simulation } from '../sim/Simulation';
import { defaultTunables } from '../ui/DevPanel';
import * as THREE from 'three';

function fail(message: string): never {
  throw new Error(message);
}

function frame(t: number, yaw = 0, roll = 0): CamFrame {
  return {
    t,
    dt: 1 / 60,
    mouse: [0, 0],
    pointerLock: true,
    keys: [],
    lmb: false,
    rmb: false,
    yaw,
    pitch: 0,
    quat: [0, 0, 0, 1],
    euler: [0, 0, 0],
    camPos: [0, 1, -4],
    camFwd: [0, 0, 1],
    camUp: [0, 1, 0],
    roll,
    boomPos: [0, 1, -4],
    boomEased: [0, 1, -4],
    upBefore: [0, 1, 0],
    upAfter: [0, 1, 0],
    upRebuilt: false,
    limitClimb: false,
    rise: 0,
    camMode: 'chase',
    action: 'none',
    throwPhase: -1,
    kickPhase: -1,
    swimFwd: [0, 0, 1],
    swimUp: [0, 1, 0],
    swimVel: [0, 0, 0],
    ballCam: false,
    ballCamLive: false,
    holding: false,
    guard: false,
    leaveSphere: false,
    outside: false,
    boom: 4,
  };
}

if (loggedRise(['KeyR']) !== 1 || loggedRise(['Space']) !== 1) fail('R and Space should log a rise');
if (loggedRise(['KeyF']) !== -1 || loggedRise(['ControlLeft']) !== -1 || loggedRise(['ControlRight']) !== -1) {
  fail('F and Ctrl should log a sink');
}
if (loggedRise(['KeyR', 'KeyF']) !== 0 || loggedRise(['Space', 'ControlLeft']) !== 0) fail('rise and sink should cancel');
if (loggedRise(['KeyW']) !== 0) fail('swim keys are not rise');

const level = cameraRoll([0, 0, 1], [0, 1, 0], [0, 1, 0]);
if (Math.abs(level) > 1e-6) fail(`level camera roll was ${level}`);
const flipped = cameraRoll([0, 0, 1], [0, -1, 0], [0, 1, 0]);
if (Math.abs(Math.abs(flipped) - Math.PI) > 1e-3) fail(`inverted camera roll was ${flipped}`);

const idle = new CameraLog();
idle.capture(frame(0));
idle.note('pitch-clamp');
idle.mark();
if (idle.liveFrames().length !== 0) fail('an idle log stored a frame');

const log = new CameraLog();
if (log.toggle() !== true || !log.recording) fail('F8 did not start');
log.mark();
log.capture(frame(0));
if (log.liveFrames()[0]?.mark !== 'glitch') fail('F9 did not stamp the next frame');
log.note('pitch-clamp');
log.note('pitch-clamp');
log.capture(frame(1));
const events = log.liveFrames()[1]?.events ?? [];
if (events.length !== 1 || events[0] !== 'pitch-clamp') fail(`clamp notes did not collapse (${events.join(',')})`);
log.capture(frame(10, 0));
log.capture(frame(10.01, 3));
const jumped = log.liveFrames().at(-1)?.events ?? [];
if (!jumped.includes('yaw-jump')) fail('a large yaw step was not marked');
const mild = frame(10.02);
mild.camFwd = [Math.sin(0.05), 0, Math.cos(0.05)];
log.capture(mild);
if ((log.liveFrames().at(-1)?.events ?? []).includes('view-jump')) fail('a 3° view step was tagged');
const hard = frame(10.03);
hard.camFwd = [Math.sin(0.25), 0, Math.cos(0.25)];
log.capture(hard);
if (!(log.liveFrames().at(-1)?.events ?? []).includes('view-jump')) fail('a forward turn over 8° was not tagged');
const flippedUp = frame(10.04);
flippedUp.camUp = [0, -1, 0];
log.capture(flippedUp);
if (!(log.liveFrames().at(-1)?.events ?? []).includes('view-jump')) fail('an up flip was not tagged');

for (let t = 0; t <= CAM_LOG_SECONDS + 5; t += 1) log.capture(frame(t));
const kept = log.liveFrames();
if (kept[0]!.t < kept[kept.length - 1]!.t - CAM_LOG_SECONDS - 0.01) {
  fail(`ring kept ${kept[0]!.t} with head ${kept[kept.length - 1]!.t}`);
}
if (kept.length < 50) fail('ring dropped the whole minute');

let savedName = '';
let savedText = '';
log.download((name, text) => {
  savedName = name;
  savedText = text;
});
if (!savedName.startsWith('blitzball-camlog-') || !savedName.endsWith('.json')) fail(`filename ${savedName}`);
if (camLogFilename(new Date('2026-11-29T17:04:05.000Z')) !== 'blitzball-camlog-2026-11-29T17-04-05-000Z.json') {
  fail('timestamp filename changed shape');
}
const parsed = JSON.parse(savedText) as { version: number; frames: CamFrame[]; marks: { label: string }[] };
if (parsed.version !== 1 || parsed.frames.length !== kept.length) fail('download did not contain the live minute');
if (!log.recording && log.toggle() !== true) fail('stop did not leave the log ready to start again');
log.toggle();

const sim = new Simulation(defaultTunables());
sim.kickoffLock = 0;
sim.pitch = 0;
const quiet: InputIntent = {
  move: new THREE.Vector3(),
  lookDelta: { x: 0, y: -40 },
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
  aimRangeDelta: 0,
  callForPass: false,
  resetBall: false,
  level: false,
  ballCamToggle: false,
  toggleDev: false,
};
sim.applyFrameLook(quiet);
const notes: string[] = [];
sim.onCamNote = (kind) => notes.push(kind);
sim.pitch = 0;
sim.applyFrameLook(quiet);
if (!notes.includes('pitch-clamp')) fail('pitch past the cap was not recorded');
sim.onCamNote = null;
notes.length = 0;
sim.pitch = 0;
sim.applyFrameLook(quiet);
if (notes.length !== 0) fail('pitch clamp ran the recorder while it was off');

console.log('camera log checks passed');
