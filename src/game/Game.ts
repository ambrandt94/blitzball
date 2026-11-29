import { ARENA_RADIUS, FIXED_DT } from './constants';
import { CameraLog, cameraRoll, loggedRise, quatToEulerYXZ, type Vec3 } from '../input/cameraLog';
import { ballInFlight, createScaleEase, gameFrameDt, playbackScale, stepScaleEase, takeFixedSteps } from '../sim/timeScale';
import { InputManager } from '../input/InputManager';
import { SceneView } from '../render/SceneView';
import { Simulation } from '../sim/Simulation';
import { BLITZBALL_OUTFITS } from '../characters/outfits';
import { loadCharacterSettings, saveCharacterSettings } from '../ui/characterSettings';
import {
  cleanIndicatorSettings,
  debugIndicatorSettings,
  loadIndicatorSettings,
  saveIndicatorSettings,
  type IndicatorSettings,
} from '../ui/indicatorSettings';
import { DevPanel, defaultTunables } from '../ui/DevPanel';
import { FrontDoor } from '../ui/frontDoor';
import { matchRoster } from '../ui/matchPresets';
import { loadPlayerProfile, type PlayMode, type PlayerProfile } from '../ui/playerProfile';
import { isOutfitId } from '../characters/outfits';
import { NetSession } from '../net/session';
import type { InputIntent } from './types';

function savedOrDebugIndicators(): IndicatorSettings {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('blitzball.indicators')) {
      return loadIndicatorSettings();
    }
  } catch {
    // No saved debug HUD. Use the full preset.
  }
  return debugIndicatorSettings();
}

/** Keep one-frame button edges until a physics step actually consumes them. */
function orEdges(pending: InputIntent, fresh: InputIntent): InputIntent {
  return {
    ...fresh,
    claim: pending.claim || fresh.claim,
    drop: pending.drop || fresh.drop,
    pass: pending.pass || fresh.pass,
    shoot: pending.shoot || fresh.shoot,
    kick: pending.kick || fresh.kick,
    burstPower: pending.burstPower || fresh.burstPower,
    aimCancel: pending.aimCancel || fresh.aimCancel,
    burst: pending.burst || fresh.burst,
    resetBall: pending.resetBall || fresh.resetBall,
    level: pending.level || fresh.level,
    ballCamToggle: pending.ballCamToggle || fresh.ballCamToggle,
    callForPass: pending.callForPass || fresh.callForPass,
  };
}

function withoutEdges(intent: InputIntent): InputIntent {
  return {
    ...intent,
    move: intent.move.clone(),
    lookDelta: { x: 0, y: 0 },
    claim: false,
    drop: false,
    pass: false,
    shoot: false,
    kick: false,
    burstPower: false,
    aimCancel: false,
    burst: false,
    resetBall: false,
    level: false,
    ballCamToggle: false,
    zoomTogglePressed: false,
    middleZoomPressed: false,
    toggleDev: false,
    aimRangeDelta: 0,
    callForPass: false,
  };
}

export class Game {
  private sim: Simulation;
  private view: SceneView;
  private input: InputManager;
  private camLog = new CameraLog();
  private camBadge: HTMLElement | null = null;
  private orbitBadge: HTMLElement | null = null;
  private dev: DevPanel;
  private front: FrontDoor | null = null;
  private net: NetSession | null = null;
  private keepNet = false;
  private debugPlay = false;
  private played = 0;
  private clockEl: HTMLElement | null = null;
  private canvas: HTMLCanvasElement;
  private accum = 0;
  private paused = false;
  private stepOnce = false;
  private scaleEase = createScaleEase();
  private last = 0;
  private running = false;
  private lastZoom = false;
  private pendingEdge: InputIntent | null = null;
  private tunables = defaultTunables();

  private scoreA: HTMLElement;
  private scoreB: HTMLElement;
  private status: HTMLElement;
  private possessionEl: HTMLElement;
  private debugStats: HTMLElement;
  private chargeEl: HTMLElement;
  private chargeFill: HTMLElement;
  private chargeLabel: HTMLElement;
  private chargePips: HTMLElement;
  private tackleEl: HTMLElement;
  private tackleFill: HTMLElement;
  private goalBanner: HTMLElement | null;
  private lastThrowFeedback = 0;
  private audioCtx: AudioContext | null = null;
  private shotMode: 'wide' | 'inside' | 'ball' | 'windup' | 'bank' | 'play' | 'held' | 'orbit' | 'catch' | null = null;

  constructor(app: HTMLElement) {
    this.canvas = document.createElement('canvas');
    app.insertBefore(this.canvas, app.firstChild);

    this.view = new SceneView(this.canvas);
    this.input = new InputManager(this.canvas);
    this.sim = new Simulation(this.tunables);
    const params = new URLSearchParams(location.search);
    const devQuery = params.has('dev');
    const shotName = params.get('shot');
    const shotLaunch =
      shotName === 'wide' ||
      shotName === 'inside' ||
      shotName === 'ball' ||
      shotName === 'windup' ||
      shotName === 'bank' ||
      shotName === 'play' ||
      shotName === 'held' ||
      shotName === 'orbit' ||
      (shotName?.startsWith('catch-') ?? false);
    if (!devQuery && !shotLaunch) this.tunables.showDebugStats = false;
    this.dev = new DevPanel(
      document.getElementById('dev-panel')!,
      this.tunables,
      (key) => {
        if (key === 'showHelp') this.applyHelp();
        if (key === 'goalAxisUp') this.sim.orientAfterUpToggle();
        if (key === 'arenaRadius') {
          this.sim.resizeArena(this.tunables.arenaRadius);
          this.view.rebuildArena();
        }
        if (
          key === 'waterStyle' ||
          key === 'waterPreset' ||
          key === 'waterRefraction' ||
          key === 'waterQuality' ||
          key === 'waterPixelScale' ||
          key === 'causticFps' ||
          key === 'causticScroll' ||
          key === 'showLightBands' ||
          key === 'waterTint' ||
          key === 'waterDeep' ||
          key === 'waterFog' ||
          key === 'waterClarity' ||
          key === 'waterFogStart' ||
          key === 'stadiumDetail' ||
          key === 'crowdDensity'
        ) {
          this.view.applyVisuals(this.visuals());
        }
      },
      {
        listBots: () => this.sim.listBots(),
        swimmerCount: (team) => this.sim.swimmerCount(team),
        maxSwimmers: () => this.sim.maxSwimmers(),
        addBot: (team, behavior) => this.sim.addBot(team, behavior),
        removeBot: (id) => this.sim.removeBot(id),
        setBotBehavior: (id, behavior) => this.sim.setBotBehavior(id, behavior),
        applyRoster: (spec) => this.sim.applyRoster(spec),
        exportRoster: () => this.sim.exportRoster(),
      },
      {
        outfits: BLITZBALL_OUTFITS.map((outfit) => ({ id: outfit.id, label: outfit.label })),
        onChange: (settings) => {
          saveCharacterSettings(settings);
          this.view.setCharacters(settings);
        },
      },
      (settings) => {
        saveIndicatorSettings(settings);
        this.view.setIndicators(settings);
      },
      {
        togglePause: () => this.togglePause(),
        step: () => {
          this.stepOnce = true;
        },
      },
    );
    this.scaleEase = createScaleEase(this.tunables.timeScale);
    this.applyHelp();
    this.view.setCharacters(loadCharacterSettings());
    this.view.setIndicators(devQuery || shotLaunch ? loadIndicatorSettings() : cleanIndicatorSettings());
    this.front = new FrontDoor({
      onStart: (profile) => this.beginPlay(profile),
      onResume: () => this.resumeFromMenu(),
      onPause: () => this.openPause(),
      onOnline: (session) => this.beginOnline(session),
    });
    this.input.onUnlock = () => {
      if (this.front?.isFlowOpen()) return;
      this.openPause();
    };
    if (devQuery && !shotLaunch) {
      const profile = loadPlayerProfile();
      this.beginPlay({ ...profile, mode: 'debug' });
    } else if (shotLaunch) {
      this.dev.applySavedDebug();
      this.dev.setVisible(false);
    } else {
      this.dev.setVisible(false);
      this.input.setSuspended(true);
      this.paused = true;
      this.hideHud(true);
      this.front.openFlow();
      const room = params.get('room');
      if (room) this.front.openOnline(room);
    }
    const shot = new URLSearchParams(location.search).get('shot');
    if (
      shot === 'wide' ||
      shot === 'inside' ||
      shot === 'ball' ||
      shot === 'windup' ||
      shot === 'bank' ||
      shot === 'play' ||
      shot === 'held' ||
      shot === 'orbit' ||
      (shot?.startsWith('catch-') ?? false)
    ) {
      const mode =
        shot?.startsWith('catch-')
          ? 'catch'
          : shot === 'wide' ||
              shot === 'inside' ||
              shot === 'ball' ||
              shot === 'windup' ||
              shot === 'bank' ||
              shot === 'play' ||
              shot === 'held' ||
              shot === 'orbit'
            ? shot
            : null;
      this.shotMode = mode;
      this.tunables.showDebugStats = false;
      const hud = document.getElementById('hud');
      if (hud && shot !== 'orbit') hud.style.display = 'none';
      const dev = document.getElementById('dev-panel');
      if (dev) dev.style.display = 'none';
      if (shot === 'windup' || shot === 'bank' || shot === 'held') this.poseStill();
      if (shot === 'orbit') this.poseOrbit();
      if (shot?.startsWith('catch-')) this.poseCatch(shot);
    }

    const ballCamBtn = document.getElementById('ball-cam');
    ballCamBtn?.addEventListener('click', () => {
      this.tunables.ballCam = !this.tunables.ballCam;
    });
    this.scoreA = document.getElementById('score-a')!;
    this.scoreB = document.getElementById('score-b')!;
    this.clockEl = document.getElementById('clock');
    this.status = document.getElementById('status')!;
    this.possessionEl = document.getElementById('possession')!;
    this.debugStats = document.getElementById('debug-stats')!;
    this.chargeEl = document.getElementById('charge')!;
    this.chargeFill = document.getElementById('charge-fill')!;
    this.chargeLabel = document.getElementById('charge-label')!;
    this.chargePips = document.getElementById('charge-pips')!;
    this.tackleEl = document.getElementById('tackle-meter')!;
    this.tackleFill = document.getElementById('tackle-fill')!;
    this.goalBanner = document.getElementById('goal-banner');

    this.view.applyVisuals(this.visuals());
    this.camBadge = document.getElementById('cam-rec');
    this.orbitBadge = document.getElementById('orbit-mode');
    this.dev.onToggleCamLog = () => this.toggleCamLog();
    this.dev.onMarkCamLog = () => {
      this.camLog.mark();
    };
    this.onResize();
    window.addEventListener('resize', this.onResize);
  }

  private visuals() {
    return {
      waterStyle: this.tunables.waterStyle,
      waterPreset: this.tunables.waterPreset,
      waterRefraction: this.tunables.waterRefraction,
      waterQuality: this.tunables.waterQuality,
      waterPixelScale: this.tunables.waterPixelScale,
      causticFps: this.tunables.causticFps,
      causticScroll: this.tunables.causticScroll,
      showLightBands: this.tunables.showLightBands,
      waterTint: this.tunables.waterTint,
      waterDeep: this.tunables.waterDeep,
      waterFog: this.tunables.waterFog,
      waterClarity: this.tunables.waterClarity,
      waterFogStart: this.tunables.waterFogStart,
      stadiumDetail: this.tunables.stadiumDetail,
      crowdDensity: this.tunables.crowdDensity,
    };
  }

  /** Still of the guard mark, a directional swipe, or the catch bubble. Physics does not step. */
  private poseCatch(shot: string): void {
    const human = this.sim.getHuman();
    for (const player of this.sim.players) {
      if (player.id !== human.id) player.active = false;
    }
    human.position.set(0, -0.15, 0);
    human.velocity.set(0, 0, 0);
    human.facing.set(0, 0, 1);
    human.up.set(0, 1, 0);
    human.hasBall = false;
    this.sim.yaw = 0;
    this.sim.pitch = -0.28;
    this.sim.noteLookEdit();
    this.sim.kickoffLock = 0;
    this.sim.tunables.camDistance = 3.5;
    this.sim.tunables.camHeight = 1.05;
    this.sim.tunables.camRecenter = false;
    this.sim.tunables.showHelp = false;
    this.sim.ball.velocity.set(0, 0, 0);
    this.sim.ball.claimLock = 0;
    const kind = shot.slice('catch-'.length);
    const aim: Record<string, [number, number]> = {
      aim: [0.05, 0.78],
      high: [0, 0.86],
      low: [0, -0.86],
      left: [-0.86, 0.08],
      right: [0.86, 0.08],
      centre: [0, 0],
      bubble: [0, 0.35],
    };
    const [side, lift] = aim[kind] ?? [0, 0.7];
    if (kind === 'bubble') {
      human.hasBall = true;
      human.catchDir = 'centre';
      human.swipe = 0.45;
      human.actionPose = 'claim';
      this.sim.ball.possession = 'held';
      this.sim.ball.ownerId = human.id;
      this.sim.ball.position.set(0.12, 0.42, 0.62);
      this.sim.catchPop = this.sim.tunables.catchGizmoTime;
      this.sim.catchPopAt.copy(this.sim.ball.position);
      this.sim.guarding = false;
      return;
    }
    const posed = kind === 'high' || kind === 'low' || kind === 'left' || kind === 'right' || kind === 'centre';
    human.catchDir = posed ? kind : 'high';
    human.swipe = posed ? 1 : 0;
    human.actionPose = posed ? 'claim' : 'none';
    this.sim.guarding = true;
    this.sim.catchAimX = side;
    this.sim.catchAimY = lift;
    this.sim.ball.possession = 'free';
    this.sim.ball.ownerId = null;
    this.sim.ball.position.set(side * 0.55, 0.35 + lift * 0.45, 1.05);
  }

  /** Side view with the orbit badge up. Physics does not step. */
  private poseOrbit(): void {
    const human = this.sim.getHuman();
    human.position.set(0, 0, 0);
    human.velocity.set(0, 0, 0);
    human.facing.set(0, 0, 1);
    human.up.set(0, 1, 0);
    this.sim.yaw = 0;
    this.sim.pitch = 0.12;
    this.sim.noteLookEdit();
    this.sim.orbiting = true;
    this.sim.orbitYaw = 1.15;
    this.sim.orbitPitch = 0.08;
    this.sim.kickoffLock = 0;
    this.sim.tunables.showHelp = false;
    this.sim.tunables.camDistance = 4.2;
    for (const player of this.sim.players) {
      if (player.id !== human.id) player.active = false;
    }
    const hints = document.getElementById('hints');
    if (hints) hints.hidden = true;
    const badge = document.getElementById('orbit-mode');
    if (badge) badge.hidden = false;
  }

  /** Park the human in frame for the windup and bank stills. Physics does not step. */
  private poseStill(): void {
    const human = this.sim.getHuman();
    human.position.set(0, 0, 0);
    human.velocity.set(0, 0, 0);
    human.facing.set(0, 0, 1);
    human.up.set(0, 1, 0);
    human.actionPose = this.shotMode === 'windup' || this.shotMode === 'held' ? 'hold' : 'none';
    human.actionPoseTime = 0.2;
    this.sim.kickoffLock = 0;
    this.sim.strafing = this.shotMode === 'windup';
    if (this.shotMode === 'windup' || this.shotMode === 'held') {
      human.hasBall = true;
      this.sim.ball.possession = 'held';
      this.sim.ball.ownerId = human.id;
      this.sim.ball.position.set(0, 0.2, 0.7);
      if (this.shotMode === 'windup') {
        this.sim.charge.active = true;
        this.sim.charge.kind = 'shoot';
        // The clip holds the ball behind the head from 0.3s to 0.45s. 0.36 is that cock.
        this.sim.charge.amount = 0.36;
        this.sim.shotAim.active = true;
      }
    } else {
      human.hasBall = false;
      human.velocity.set(16, 2, 5);
      this.sim.ball.possession = 'free';
      this.sim.ball.ownerId = null;
      this.sim.ball.position.set(0, -6, 18);
    }
    for (const p of this.sim.players) {
      if (p.id !== human.id) p.active = false;
    }
  }

  start(): void {
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * Math.min(devicePixelRatio, 2));
    this.canvas.height = Math.floor(h * Math.min(devicePixelRatio, 2));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.view.setSize(w, h);
  };

  private frame = (now: number): void => {
    if (!this.running) return;
    const wallDt = Math.min(1, (now - this.last) / 1000);
    const dt = Math.min(0.05, wallDt);
    this.last = now;

    if (this.shotMode) {
      this.view.sync(this.sim, false, dt);
      this.view.render();
      requestAnimationFrame(this.frame);
      return;
    }

    const fresh = this.input.sample(dt);
    const playback = this.input.takePlayback();
    if (playback.pause) this.togglePause();
    if (playback.step) this.stepOnce = true;
    if (playback.help && this.debugPlay) this.dev.setShowHelp(!this.tunables.showHelp);
    if (fresh.toggleDev && this.debugPlay) this.dev.toggle();
    if (!this.paused && !this.front?.isFlowOpen()) this.played += wallDt;
    // Mouse look is a per-frame distance, not a per-tick rate. Arm the shot
    // first so this sample is the curve's origin: it does not bend the arc
    // and it does not turn the camera. Later samples do. Apply it once.
    this.sim.armShotAim(fresh);
    this.sim.noteOrbitToggle(Boolean(fresh.orbitToggle));
    this.sim.applyFrameLook(fresh, dt);
    this.sim.nudgeAimDistance(fresh.aimRangeDelta);
    this.sim.noteZoomToggle(fresh);

    const intent = this.pendingEdge ? orEdges(this.pendingEdge, fresh) : fresh;
    this.net?.beforeStep(this.sim);

    const targetScale = playbackScale(
      this.tunables.timeScale,
      this.tunables.timeScaleFlightOnly,
      ballInFlight(this.sim.ball),
    );
    if (!this.paused) stepScaleEase(this.scaleEase, targetScale, dt);
    const gameDt = gameFrameDt(dt, this.scaleEase.value, this.paused, this.stepOnce, FIXED_DT);
    const clock = takeFixedSteps(
      this.accum,
      dt,
      this.scaleEase.value,
      FIXED_DT,
      8,
      this.paused,
      this.stepOnce,
    );
    this.accum = clock.accum;
    this.stepOnce = false;
    for (let steps = 0; steps < clock.steps; steps++) {
      this.sim.step(FIXED_DT, steps === 0 ? intent : withoutEdges(intent));
    }
    this.pendingEdge = clock.steps > 0 ? null : intent;
    this.net?.afterStep(this.sim, intent);

    this.sim.updateAimPresentation(fresh, dt, gameDt);
    this.lastZoom = this.sim.isZoomOut(fresh);
    this.view.sync(this.sim, this.lastZoom, gameDt, dt);
    this.view.render();
    this.recordCamera(dt);
    this.updateHud();

    requestAnimationFrame(this.frame);
  };

  /** F8 toggles. The sample is skipped entirely unless a log is open. */
  private recordCamera(dt: number): void {
    const limitClimb = this.sim.takeLimitClimb();
    const edge = this.input.takeCamLog();
    if (edge.toggle) this.toggleCamLog();
    if (!this.camLog.recording) return;
    if (edge.mark) this.camLog.mark();
    if (limitClimb) this.camLog.note('limit-climb');
    if (this.view.chaseSample().rebuilt) this.camLog.note('up-rebuild');
    this.camLog.capture(this.cameraSample(dt, limitClimb));
  }

  private toggleCamLog(): void {
    const on = this.camLog.toggle();
    this.sim.onCamNote = on ? (kind) => this.camLog.note(kind) : null;
    if (this.camBadge) this.camBadge.hidden = !on;
    this.dev.setCamLogRecording(on);
    if (!on) this.camLog.download();
  }

  private cameraSample(dt: number, limitClimb: boolean) {
    const human = this.sim.getHuman();
    const camera = this.view.camera;
    const chase = this.view.chaseSample();
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    const forward: Vec3 = [-e[8]!, -e[9]!, -e[10]!];
    const camUp: Vec3 = [e[4]!, e[5]!, e[6]!];
    const pos = camera.position;
    const q = camera.quaternion;
    const round = (n: number) => Math.round(n * 10000) / 10000;
    const vec = (x: number, y: number, z: number): Vec3 => [round(x), round(y), round(z)];
    const euler = quatToEulerYXZ(q.x, q.y, q.z, q.w);
    const raw = this.input.rawMouse();
    const buttons = this.input.mouseButtons();
    const keys = this.input.heldKeys();
    const dx = pos.x - human.position.x;
    const dy = pos.y - human.position.y;
    const dz = pos.z - human.position.z;
    const world: Vec3 = this.sim.tunables.goalAxisUp ? [0, 0, 1] : [0, 1, 0];
    const rise = loggedRise(keys);
    return {
      t: round(this.camLog.now()),
      dt: round(dt),
      mouse: [round(raw.x), round(raw.y)] as [number, number],
      pointerLock: this.input.isPointerLocked(),
      keys,
      lmb: buttons.left,
      rmb: buttons.right,
      yaw: round(this.sim.yaw),
      pitch: round(this.sim.pitch),
      quat: [round(q.x), round(q.y), round(q.z), round(q.w)] as [number, number, number, number],
      euler: vec(euler[0], euler[1], euler[2]),
      camPos: vec(pos.x, pos.y, pos.z),
      camFwd: vec(forward[0], forward[1], forward[2]),
      camUp: vec(camUp[0], camUp[1], camUp[2]),
      roll: round(cameraRoll(forward, camUp, world)),
      boomPos: vec(chase.boom.x, chase.boom.y, chase.boom.z),
      boomEased: vec(chase.eased.x, chase.eased.y, chase.eased.z),
      upBefore: vec(chase.upBefore.x, chase.upBefore.y, chase.upBefore.z),
      upAfter: vec(chase.upAfter.x, chase.upAfter.y, chase.upAfter.z),
      upRebuilt: chase.rebuilt,
      limitClimb,
      rise,
      camMode: this.sim.cameraMode(),
      action: human.actionPose,
      throwPhase: round(this.sim.throwClock()),
      kickPhase: round(this.sim.dropKickPhase(human.id)),
      swimFwd: vec(human.facing.x, human.facing.y, human.facing.z),
      swimUp: vec(human.up.x, human.up.y, human.up.z),
      swimVel: vec(human.velocity.x, human.velocity.y, human.velocity.z),
      ballCam: this.sim.tunables.ballCam,
      ballCamLive: this.sim.ballCamLive(),
      holding: human.hasBall && this.sim.ball.ownerId === human.id,
      guard: this.sim.guarding,
      leaveSphere: this.sim.tunables.camLeaveSphere,
      outside: pos.length() > ARENA_RADIUS + 0.05,
      boom: round(Math.hypot(dx, dy, dz)),
    };
  }

  private applyHelp(): void {
    const hints = document.getElementById('hints');
    const mark = document.getElementById('help-hint');
    const shown = this.tunables.showHelp;
    if (hints) hints.hidden = !shown;
    if (mark) mark.hidden = shown;
  }

  private togglePause(): void {
    if (this.front?.isFlowOpen()) return;
    if (this.paused || this.front?.isPauseOpen()) this.resumeFromMenu();
    else this.openPause();
  }

  private openPause(): void {
    if (!this.front || this.front.isFlowOpen() || this.front.isPauseOpen()) return;
    this.paused = true;
    this.dev.setPaused(true);
    this.input.setSuspended(true);
    this.front.showPause({
      resume: () => this.resumeFromMenu(),
      mode: () => {},
      character: () => {},
      menu: () => {
        this.front?.hidePause();
        this.paused = true;
        this.input.setSuspended(true);
        this.hideHud(true);
        this.dev.setVisible(false);
        this.front?.openFlow();
      },
    });
  }

  private resumeFromMenu(): void {
    this.front?.hidePause();
    this.front?.closeFlow();
    this.input.setSuspended(false);
    this.paused = false;
    this.dev.setPaused(false);
    this.hideHud(false);
  }

  private beginOnline(session: NetSession): void {
    this.net?.close();
    this.net = session;
    this.keepNet = true;
    session.onRoster = () => this.applyNetLooks();
    session.onClosed = () => {
      if (this.net !== session) return;
      this.net = null;
      const names = document.getElementById('net-names');
      if (names) names.hidden = true;
      this.paused = true;
      this.input.setSuspended(true);
      this.hideHud(true);
      this.front?.openFlow();
    };
    this.beginPlay({ ...loadPlayerProfile(), mode: 'match' });
    this.applyNetLooks();
  }

  private applyNetLooks(): void {
    const session = this.net;
    const names = document.getElementById('net-names');
    if (!session) {
      if (names) names.hidden = true;
      return;
    }
    if (names) {
      names.hidden = false;
      names.textContent = `${session.code} · ${session.members.map((member) => member.name).join(' · ')}`;
    }
    for (const member of session.members) {
      if (member.seat === session.seat || !isOutfitId(member.look.outfit)) continue;
      const id = session.displayId(member.seat, this.sim);
      if (id < 0) continue;
      this.view.setPeerLook(id, {
        outfit: member.look.outfit,
        tone: member.look.tone,
        hair: member.look.hair,
        hairColor: member.look.hairColor,
        teamColor: member.look.teamColor,
      });
    }
  }

  private beginPlay(profile: PlayerProfile): void {
    if (!this.keepNet) {
      this.net?.close();
      this.net = null;
      const names = document.getElementById('net-names');
      if (names) names.hidden = true;
    }
    this.keepNet = false;
    this.played = 0;
    if (profile.mode === 'debug') {
      this.debugPlay = true;
      this.dev.applySavedDebug();
      this.dev.useIndicators(savedOrDebugIndicators(), false);
      this.dev.setVisible(true);
      this.setHudClean(false);
    } else {
      this.debugPlay = false;
      this.dev.applyShipped();
      this.tunables.showDebugStats = false;
      this.tunables.showHelp = false;
      this.dev.useIndicators(cleanIndicatorSettings(), false);
      this.dev.setVisible(false);
      this.applyPlayMode(profile.mode);
      this.setHudClean(true);
      this.applyHelp();
    }
    this.view.setPlayerLook(profile);
    const nameEl = document.getElementById('score-name');
    if (nameEl) nameEl.textContent = profile.name || 'Blue';
    this.sim.resetKickoff();
    this.front?.closeFlow();
    this.front?.hidePause();
    this.input.setSuspended(false);
    this.paused = false;
    this.dev.setPaused(false);
    this.hideHud(false);
  }

  private applyPlayMode(mode: PlayMode): void {
    if (mode === 'match') {
      this.tunables.defenseActive = true;
      this.tunables.soloOpponent = false;
      this.sim.applyRoster(matchRoster('3v3', true));
      return;
    }
    if (mode === 'practice') {
      this.tunables.defenseActive = false;
      this.tunables.soloOpponent = false;
      this.sim.applyRoster({ home: [], away: [], preset: 'custom', withGoalies: false });
      return;
    }
    if (mode === 'dummy') {
      this.tunables.defenseActive = false;
      this.tunables.soloOpponent = true;
      this.sim.applyRoster({ home: [], away: ['chaser'], preset: 'custom', withGoalies: false });
    }
  }

  private hideHud(hidden: boolean): void {
    const hud = document.getElementById('hud');
    if (hud) hud.hidden = hidden;
  }

  private setHudClean(clean: boolean): void {
    document.getElementById('hud')?.classList.toggle('hud-clean', clean);
  }

  private updateHud(): void {
    this.scoreA.textContent = String(this.sim.match.score[0]);
    this.scoreB.textContent = String(this.sim.match.score[1]);
    if (this.clockEl) {
      const total = Math.max(0, Math.floor(this.played));
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      this.clockEl.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }
    this.status.textContent = this.sim.match.statusMessage;
    const ballCamBtn = document.getElementById('ball-cam');
    if (ballCamBtn) {
      const on = this.tunables.ballCam;
      ballCamBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      ballCamBtn.textContent = on ? 'Ball cam' : 'Ball cam off';
    }
    this.goalBanner?.classList.toggle('show', this.sim.goalCelebrate > 0);
    if (this.orbitBadge) this.orbitBadge.hidden = this.sim.cameraMode() === 'chase';

    const b = this.sim.ball;
    this.possessionEl.classList.remove('you', 'orange', 'free');
    if (this.sim.goalCelebrate > 0) {
      this.possessionEl.textContent = 'Goal';
      this.possessionEl.classList.add('you');
    } else if (this.sim.kickoffLock > 0) {
      this.possessionEl.textContent = 'Face-off';
      this.possessionEl.classList.add('free');
    } else if (b.possession === 'held' && b.ownerId !== null) {
      if (b.ownerId === this.sim.humanId) {
        this.possessionEl.textContent = 'You have the ball';
        this.possessionEl.classList.add('you');
      } else {
        const owner = this.sim.players[b.ownerId];
        if (owner?.team === 0 && owner.role === 'ai') {
          this.possessionEl.textContent = this.debugPlay ? 'Teammate has the ball' : 'Teammate has it';
          this.possessionEl.classList.add('you');
        } else {
          const team = owner?.team === 1 ? 'Orange' : 'Blue';
          this.possessionEl.textContent = this.debugPlay ? `${team} has the ball` : 'They have the ball';
          this.possessionEl.classList.add(owner?.team === 1 ? 'orange' : 'you');
        }
      }
    } else {
      this.possessionEl.textContent = this.debugPlay ? 'Ball free — LMB grab, double-click dive' : 'Ball is free';
      this.possessionEl.classList.add('free');
    }

    const readout = this.sim.throwReadout;
    if (readout.feedback !== this.lastThrowFeedback) {
      this.lastThrowFeedback = readout.feedback;
      this.flashCharge();
      this.playTap();
    }
    if (this.sim.charge.active) {
      this.chargeEl.classList.add('visible');
      const pct = Math.round(this.sim.charge.amount * 100);
      this.chargeFill.style.width = `${pct}%`;
      const shooting = this.sim.charge.kind === 'shoot' || this.sim.charge.kind === 'kick';
      const kicking = this.sim.charge.kind === 'kick';
      const dist =
        shooting && this.sim.landingMarker.visible ? Math.round(this.sim.landingMarker.distance) : 0;
      const tapMode = shooting && this.tunables.powerMode === 'tap';
      const mode = this.tunables.powerMode;
      this.syncPips(tapMode ? Math.max(1, readout.tapMax) : 0, readout.taps);
      if (tapMode) {
        this.chargeLabel.textContent = dist > 0 ? `${kicking ? 'Kick tap' : 'Tap'} ${readout.taps}/${readout.tapMax} · ${dist}u` : `${kicking ? 'Kick tap' : 'Tap'} ${readout.taps}/${readout.tapMax}`;
      } else if (shooting && mode === 'target') {
        this.chargeLabel.textContent = this.sim.landingMarker.outOfReach ? `Out of reach · ${dist}u` : `Target ${dist}u`;
      } else if (shooting && mode === 'pull') {
        this.chargeLabel.textContent = dist > 0 ? `Pull ${pct} · ${dist}u` : `Pull ${pct}`;
      } else if (shooting && dist > 0) {
        this.chargeLabel.textContent = `${kicking ? 'Kick' : 'Power'} ${pct} · ${dist}u`;
      } else {
        this.chargeLabel.textContent = kicking ? `Kick ${pct}` : shooting ? `Power ${pct}` : `Pass ${pct}`;
      }
      this.chargeEl.classList.toggle('shot', shooting);
    } else {
      this.chargeEl.classList.remove('visible');
      this.syncPips(0, 0);
    }

    const tackle = this.sim.tackleCharge;
    this.tackleEl.classList.toggle('visible', tackle.active);
    this.tackleEl.setAttribute('aria-hidden', tackle.active ? 'false' : 'true');
    if (tackle.active) this.tackleFill.style.width = `${Math.round(tackle.amount * 100)}%`;

    this.debugStats.style.display = this.tunables.showDebugStats ? 'block' : 'none';
    if (this.tunables.showDebugStats) {
      const h = this.sim.getHuman();
      const owner =
        b.ownerId === null ? 'free' : b.ownerId === this.sim.humanId ? 'you' : `p${b.ownerId}`;
      const ballDist = h.position.distanceTo(b.position);
      this.debugStats.textContent = [
        `spd ${h.velocity.length().toFixed(1)}`,
        `ball spd ${b.velocity.length().toFixed(1)} dist ${ballDist.toFixed(1)} (${owner})`,
        `up ${this.tunables.goalAxisUp ? 'goal-axis' : 'world-Y'}`,
        `zoom ${this.lastZoom ? 'out' : 'chase'} (${this.tunables.zoomHoldMode ? 'hold' : 'toggle'})`,
        this.sim.shotAim.active
          ? `arc ${b.position.distanceTo(this.sim.shotAim.target).toFixed(1)}u bend ${Math.hypot(this.sim.shotAim.bendRight, this.sim.shotAim.bendUp).toFixed(1)} ${this.tunables.powerMode}`
          : 'arc idle',
        `check ${h.burstCooldown > 0 ? h.burstCooldown.toFixed(2) + 's' : 'ready'}`,
        this.sim.catchBeacon.visible ? 'catch beacon on' : 'catch beacon off',
        `shoulder ${this.sim.shoulderLateral.toFixed(2)}`,
        this.sim.landingMarker.visible
          ? `landing ${this.sim.landingMarker.lockId !== null ? 'mate' : 'free'}`
          : 'landing off',
        this.sim.getHuman().catchReady ? 'catch ready' : this.sim.catchStance ? 'squared up' : 'catch off',
        ...(this.debugPlay ? [this.sim.debugOrientation(this.lastZoom)] : []),
        this.rosterLine(),
        this.tunables.showAiIntent
          ? this.sim.aiIntents.map((mark) => `ai${mark.id} ${mark.kind}`).join(' ') || 'ai idle'
          : 'ai intent hidden',
      ].join('\n');
    }
  }

  private rosterLine(): string {
    const roster = this.sim.exportRoster();
    const chasers = [...roster.home, ...roster.away].filter((behavior) => behavior === 'chaser').length;
    const chase = chasers === 0 ? '' : chasers === 1 ? ' · 1 chaser' : ` · ${chasers} chasers`;
    const defense = this.tunables.defenseActive ? ' · defense chases' : '';
    return `roster home ${roster.home.length} · away ${roster.away.length}${chase}${defense}`;
  }

  private syncPips(count: number, filled: number): void {
    this.chargeEl.classList.toggle('taps', count > 0);
    while (this.chargePips.children.length < count) {
      this.chargePips.appendChild(document.createElement('i'));
    }
    while (this.chargePips.children.length > count) {
      this.chargePips.lastElementChild?.remove();
    }
    for (let i = 0; i < this.chargePips.children.length; i++) {
      this.chargePips.children[i]?.classList.toggle('on', i < filled);
    }
  }

  private flashCharge(): void {
    this.chargeEl.classList.add('flash');
    window.setTimeout(() => this.chargeEl.classList.remove('flash'), 90);
  }

  /** Short click so a power tap is audible as well as visible. */
  private playTap(): void {
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    try {
      if (!this.audioCtx) this.audioCtx = new Ctx();
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.045);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {
      // Autoplay policies and missing audio devices should not stop the throw.
    }
  }
}
