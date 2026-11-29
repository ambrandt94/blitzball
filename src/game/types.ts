import type * as THREE from 'three';

export type TeamId = 0 | 1;

/** How a held throw turns into shot power. `meter` is the default. */
export type PowerMode = 'meter' | 'tap' | 'hold' | 'target' | 'pull';

export type WaterStyle = 'trailbound' | 'classic';
export type WaterPreset = 'Mockup' | 'Clearer' | 'Deeper';
export type WaterQuality = 'high' | 'low' | 'basic';
export type StadiumDetail = 'off' | 'low' | 'high';
export type CrowdDensity = 'off' | 'low' | 'high';

/** Chase look-ahead when ball cam is off. `aim` looks down the camera. */
export type LookAheadMode = 'aim' | 'move' | 'ball';

/** Saved camera framing. `custom` is any hand edit after a preset. */
export type CameraPresetId = 'close' | 'default' | 'broadcast' | 'ball' | 'cinematic' | 'custom';

export type PlayerRole = 'human' | 'ai' | 'stub';

/** `chaser` is the slow test opponent. `goalie` guards the crease. `normal` is a field bot. */
export type BotBehavior = 'normal' | 'chaser' | 'goalie';

/** Field-player counts. Goalies are extra. `custom` is a hand-edited roster. */
export type MatchPresetId = '1v1' | '1v1-goalies' | '3v3' | '4v4' | '5v5' | 'custom';

/** Active bots on each side, in slot order. Home does not include the human. */
export interface RosterSpec {
  home: BotBehavior[];
  away: BotBehavior[];
  preset?: MatchPresetId;
  /** Used by 3v3, 4v4, and 5v5. Ignored by the 1v1 presets. */
  withGoalies?: boolean;
  goalieSkill?: number;
  goalieSkillHome?: number;
  goalieSkillAway?: number;
  goalieHomeOverride?: boolean;
  goalieAwayOverride?: boolean;
}

export type PossessionState = 'free' | 'held';

/** Short pose. `hold` lasts while carrying; the others are timed. */
export type ActionPose = 'none' | 'claim' | 'hold' | 'pass' | 'shoot' | 'kick' | 'burst';

export interface Tunables {
  goalAxisUp: boolean;
  /** True: V and LB zoom while held. False: those inputs toggle. Middle mouse always toggles. */
  zoomHoldMode: boolean;
  /** When true, flip yaw so mouse-right looks left (non-standard). */
  mouseLookInvertX: boolean;
  /** When true, flip pitch so mouse-up looks down (flight-sim style). */
  mouseLookInvertY: boolean;
  wallEscapeSpeed: number;
  wallEscapeAngle: number;
  claimRadius: number;
  /** Forward length of the catch mitt. */
  catchReach: number;
  /** Multiplier on catch reach while the off-ball catch stance is held. */
  catchStanceReach: number;
  /** Multiplier on catch width while the off-ball catch stance is held. */
  catchStanceWidth: number;
  /** Pull toward the hands for a ball just outside the stance mitt. */
  catchPull: number;
  /** How far catch-ready reaches, in world units. */
  catchReadyRadius: number;
  /** Half-angle of the catch-ready cone, in radians off the aim. */
  catchReadyCone: number;
  /** Ball speed where a catch-ready reception starts to fumble. */
  fumbleSpeed: number;
  /** Speed a deflect slap gives the ball along the aim. */
  deflectStrength: number;
  holdLag: number;
  /** Ball radius in metres. Visual size, collision, and the palm socket all use it. */
  ballRadius: number;
  playerAccel: number;
  /** Cruise top speed. Sprint and the carrier tax scale this. */
  playerMaxSpeed: number;
  /** Sprint multiplier on cruise speed. */
  sprintMult: number;
  /** Loose pass speed at a full charge. */
  passSpeed: number;
  shootSpeedMin: number;
  shootSpeedMax: number;
  /** Peak speed of a full power tackle. */
  burstSpeed: number;
  /** Seconds a full power tackle can still hit someone. */
  burstDuration: number;
  /** Seconds before another check after a full power tackle. */
  burstCooldown: number;
  /** Peak speed of a quick-click shoulder check. */
  lightBurstSpeed: number;
  /** Seconds a tap can still hit someone. */
  lightBurstDuration: number;
  /** Seconds before another check after a tap. */
  lightBurstCooldown: number;
  /** Knockback of a tap, along the check. */
  lightKnock: number;
  /** Holds at or under this stay a tap. Longer holds become a power tackle. */
  tackleTapTime: number;
  /** Seconds of hold that fill the power tackle. */
  tackleChargeTime: number;
  /** Chance a power tackle knocks the ball loose, from a short charge to full. */
  tacklePopMin: number;
  tacklePopMax: number;
  /** Chance a dive staggers harder, pushes, and kills momentum. */
  tackleStaggerChance: number;
  /** Share of the target's velocity removed on that stagger. */
  tackleMomentumKill: number;
  /** Chance a dive knocks a held ball loose. */
  tackleKnockoutChance: number;
  /** After a knock-out, chance the diver comes up with the ball. */
  tackleAutograbChance: number;
  /** How far in front a grab or dive can reach, in metres. */
  grabReach: number;
  /** Peak speed of a dive lunge. */
  diveSpeed: number;
  /** Seconds before another dive. */
  diveCooldown: number;
  /** Seconds of self-stagger after a full power tackle. */
  tackleSelfStagger: number;
  /** Knockback of a full power tackle, along the check. */
  checkKnock: number;
  ballDrag: number;
  /** Pulls a loose aim toward the opponent goal. Not the teammate snap. */
  aimAssist: number;
  /** When true, the look cursor, throw preview, and pass pick stick to a teammate. */
  snapAimToTeammates: boolean;
  /** How wide that stick is. 1 is a full snap. 0 leaves the aim where it was pointed. */
  snapAimStrength: number;
  showChargeGhost: boolean;
  showDebugStats: boolean;
  /** On-screen control list. Shown on the first visit. */
  showHelp: boolean;
  /** Max facing rate, radians per second. */
  bodyTurnRate: number;
  /** Seconds the turn rate takes to catch up. Higher is smoother. */
  turnSmooth: number;
  /** Speed under which facing falls back to aim / camera. */
  bodyIdleSpeed: number;
  /** Paddle cycles per second at full speed. */
  swimAnimRate: number;
  /** Arm/leg swing in radians at full speed. */
  swimAnimAmount: number;
  swimAnim: boolean;
  /** Speed multiplier while right-click strafe/aim is held. */
  strafeSpeedMult: number;
  /**
   * At the camera pitch cap, how far forward-swim leaves the camera ray
   * toward straight up or straight down. 1 is fully vertical.
   */
  limitClimb: number;
  /** How strongly R/F, and Space/Ctrl, rise and sink against WASD. */
  riseWeight: number;
  /** Mouse scale while Tab is orbiting the camera. 1 matches normal look. */
  orbitSens: number;
  /** How fast Tab eases the orbit back onto the chase view, in 1/seconds. */
  orbitReturn: number;
  /** Extra speed scale while right-click is the goalie guard (W/S are world up/down). */
  goalieGuardSpeed: number;
  /** How far the guard aim must leave centre before the catch is high, low, left, or right. */
  catchAimDeadzone: number;
  /** Seconds a grab swipe holds the arms out. */
  catchSwipeTime: number;
  /** Seconds the catch bubble stays around the ball. */
  catchGizmoTime: number;
  /** Look-ray distance from the hand to the marker when an aim starts. */
  arcAimDistance: number;
  /** World units per second WASD slides the aim marker. */
  arcAimSpeed: number;
  /** World units of Bezier-control bend per radian of mouse while aiming. */
  arcBendSpeed: number;
  /** Cap on mouse bend as a fraction of the hand→marker chord. */
  arcBendLimit: number;
  /**
   * How far the landing slides opposite the mouse bend, as a fraction of that bend.
   * Zero keeps the end on the aim ray. Throws and kicks both use it.
   */
  curveAimOffset: number;
  /** How fast curve eases toward the current stick or mouse offset, per second. */
  curveReturnSpeed: number;
  /** Fraction of full deflection that still counts as straight. */
  curveDeadzone: number;
  /** Resting lob height as a fraction of the hand→marker chord. */
  arcHeight: number;
  /**
   * Optional side bias toward the throwing hand, as a fraction of the chord.
   * The default is 0, so a click with no mouse movement throws straight.
   */
  arcHandCurve: number;
  /** How fast the shot power meter sweeps, in full-scales per second. Hold mode fills at this rate. */
  shotPowerRate: number;
  /**
   * `meter` oscillates, `tap` counts clicks after release, `hold` fills until you let go.
   * `target` sets power from the landing distance. `pull` sets it from a backward drag.
   */
  powerMode: PowerMode;
  /** Seconds after release that tap mode still accepts power clicks. */
  tapWindow: number;
  /** Taps that reach full power. Zero taps stays a soft touch. */
  tapMax: number;
  /** Extra loft at full power, as a fraction of the chord. Mouse bend stays the larger shape control. */
  shotPowerAngle: number;
  /** Extra radius on the look ray for snapping a shot onto a teammate. */
  teammateLockRadius: number;
  /**
   * World units past the aim marker a shot will still carry into a goal.
   * Zero keeps the ball on the marker.
   */
  shotCarry: number;
  /** When false, the opposing team holds its spots and does not chase or tackle. */
  defenseActive: boolean;
  /**
   * One slow enemy chases the ball and, once they have it, wanders.
   * They never pass or shoot. Other AI is parked.
   */
  soloOpponent: boolean;
  /** 0–100. Team 0 (blue) field players: aim, timing, and lane judgment. */
  fieldSkillA: number;
  /** 0–100. Team 1 (orange) field players. */
  fieldSkillB: number;
  /** Draw each field player's intent and the line to its target. */
  showAiIntent: boolean;
  /** Shell radius. Changing it rebuilds the sphere, goals, and dressing. */
  arenaRadius: number;
  /** Seconds the teammate holds the ball before passing it back. */
  teammatePassDelay: number;
  /** World-unit shift of the over-the-shoulder camera while strafing. */
  shoulderOffset: number;
  /** Ease rate for that shift (1/seconds). Higher is snappier. */
  shoulderTransition: number;
  /** Seconds to settle into the upright aim tread, and back to the swim. */
  aimPostureBlend: number;
  /** Critically damped rate for clip weights and pose layers. Higher is snappier. */
  blendStiffness: number;
  /** Radians of body roll at full lateral speed. */
  bankAmount: number;
  /** Kick landing distance relative to a throw of the same power. */
  kickRange: number;
  /** Kick flight speed relative to a throw of the same power. */
  kickSpeed: number;
  /** How much of the throw's curve a kick keeps. */
  kickCurve: number;
  /** Extra seconds after release before the foot meets the ball. */
  kickWindup: number;
  /** Seconds from the shot press to the overhand release frame. */
  throwWindup: number;
  /** Opening of that wind-up: limbs snap in and drift dies. */
  throwBrace: number;
  /** Fraction of the wind-up where the ball leaves, on the lunge. */
  throwRelease: number;
  /** Forward speed added along the aim when the overhand releases. */
  throwLunge: number;
  /** Seconds from the kick press to the end of the dropkick. */
  kickDropTime: number;
  /** Fraction of the dropkick where the straight leg meets the ball. */
  kickStrike: number;
  /** Metres per second added to a fully charged clean strike. */
  kickPower: number;
  /** How wide the clean part of the swing is, in swing-phase units. */
  kickSweet: number;
  /** Radius of the foot's hit volume, in metres. */
  kickReach: number;
  /** Half-angle of the first-time volley, in radians off the aim. */
  volleyCone: number;
  /** Radians of aim error at full approach speed. */
  volleySpread: number;
  /** Scales throw speed. Kicks are measured against this. */
  throwSpeedScale: number;
  /** Chase camera distance behind the swimmer. */
  camDistance: number;
  /** Camera height above the chase line, in world units. */
  camHeight: number;
  /** Extra pitch of the camera boom, in radians. Positive lifts the camera. */
  camPitch: number;
  /** Chase field of view. Wide view adds the built-in zoom-out gap on top. */
  camFov: number;
  /** How quickly the chase camera catches its pose (1/seconds). Higher is stiffer. */
  camLag: number;
  /** 0..1. 1 keeps the camera on the boom with no position lag. */
  camStiffness: number;
  /** Picture catch-up rate, in 1/seconds. */
  camSwivel: number;
  /** Where the chase look-ahead points when ball cam is off. */
  lookAhead: LookAheadMode;
  /** After the mouse rests, ease the view back behind the body. */
  camRecenter: boolean;
  /** Seconds of still look before auto-recenter starts. */
  camRecenterDelay: number;
  /** Look at the ball instead of down the aim. */
  ballCam: boolean;
  /** Camera distance while V or middle-click wide view is on. */
  wideDistance: number;
  /** Keep the chase camera inside the shell. Off lets a long follow sit outside. */
  camShell: boolean;
  /**
   * When on, the chase boom is not shortened at the shell, so the camera can
   * sit outside the sphere and look in. Default off: the boom stays inside.
   */
  camLeaveSphere: boolean;
  /** Named camera setup. `custom` means the sliders no longer match a preset. */
  cameraPreset: CameraPresetId;
  /** Stadium sunbeams. Off hides them; strength scales what is left at the shell. */
  showSunbeams: boolean;
  /** 0 hides the shafts. 1 is the tuned rim brightness. */
  sunbeamIntensity: number;
  /** Trailbound v2 shell, or the earlier smooth shader. */
  waterStyle: WaterStyle;
  /** v2 look. Clearer keeps swimmers upright through the lens. */
  waterPreset: WaterPreset;
  /** Named water colour. `custom` is whatever was saved from the sliders. */
  waterLook: string;
  /** Off uses the shader's flat tint instead of a background render. */
  waterRefraction: boolean;
  /** High is a full refraction target. Low is half res. Basic skips the shader. */
  waterQuality: WaterQuality;
  /** 1 is native. 2 and 3 render smaller and upscale with hard pixels. */
  waterPixelScale: number;
  /** Caustic web frames per second. */
  causticFps: number;
  /** Caustic drift in tiles per second. */
  causticScroll: number;
  /** Diagonal light bands across the water view. */
  showLightBands: boolean;
  /** Mid water colour. `#2E8A84` is the Clearer body. */
  waterTint: string;
  /** Deep water the distance falloff blends toward. */
  waterDeep: string;
  /** Kept with the palette. The falloff target is `waterDeep`. */
  waterFog: string;
  /** 1 is clear water. 0 is the thickest fog. */
  waterClarity: number;
  /** Metres that stay untinted before the falloff begins. */
  waterFogStart: number;
  /** Instanced colosseum. Off hides it. Low drops towers, banners, and halos. */
  stadiumDetail: StadiumDetail;
  /** Instanced spectator billboards. */
  crowdDensity: CrowdDensity;
  /** Arm's length of the goalie save volume, in metres from the chest. */
  goalieReach: number;
  /** Seconds after a shot is read before the goalie commits to a line. */
  goalieReaction: number;
  /** 0–1. Higher makes stretches and hard shots parry instead of stick. */
  goalieCatchDifficulty: number;
  /** Simulation speed relative to the rendered frame. 1 is real time. */
  timeScale: number;
  /** When true, `timeScale` applies only while the ball is in flight. */
  timeScaleFlightOnly: boolean;
  /** 0–100. Reaction, prediction, speed, and catch chance for both goalies. */
  goalieSkill: number;
  /** Used when the home override is on. */
  goalieSkillHome: number;
  /** Used when the away override is on. */
  goalieSkillAway: number;
  goalieHomeOverride: boolean;
  goalieAwayOverride: boolean;
}

/** Yellow landing dot. RMB places it on the straight throw; a shot hold slides it with power. */
export interface LandingMarkerState {
  visible: boolean;
  position: THREE.Vector3;
  /** Where the cursor would sit with no curve. The focus circle stays here. */
  straightPosition: THREE.Vector3;
  /** World radius of that circle. A full curve lands the cursor on its edge. */
  focusRadius: number;
  /** Teammate the point is on, or null for a free aim along the look. */
  lockId: number | null;
  /** Hand → marker distance, world units. */
  distance: number;
  /** Min and max landing spots for the current aim. Shown while a throw is held. */
  showReach: boolean;
  minPosition: THREE.Vector3;
  maxPosition: THREE.Vector3;
  /** 1 after a power tap, decays. The view pulses the marker from this. */
  pulse: number;
  /** Target mode asked for a spot past full power. The marker draws dim and red. */
  outOfReach: boolean;
}

export interface PlayerState {
  id: number;
  team: TeamId;
  role: PlayerRole;
  /** `chaser` drifts after the ball and never passes or shoots. */
  aiBehavior: BotBehavior;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  /** Forward facing (normalized). */
  facing: THREE.Vector3;
  /** World-up relative basis when goal-axis mode is off; otherwise goal-axis up. */
  up: THREE.Vector3;
  /** Current facing rate, radians per second. Eases toward the turn cap. */
  turnOmega: number;
  sprinting: boolean;
  hasBall: boolean;
  /** Hand that cradles a held ball. Defaults to the right. */
  throwArm: 'right' | 'left';
  tackleCooldown: number;
  reclaimGrace: number;
  /**
   * Set when this player releases a pass or shot. While set, they cannot
   * pick that ball back up. Cleared once it has left them, or after selfCatchMax.
   */
  selfCatchLock: boolean;
  /** Seconds since that release. */
  selfCatchTime: number;
  /** Seconds left in the shoulder-check hit window. */
  burstTime: number;
  /** Hold-tackle. A harder knock than a tap. */
  burstStrong: boolean;
  /** Seconds before another check can start. */
  burstCooldown: number;
  /** Seconds left in a deliberate grab reach. */
  grabTime: number;
  /** 1 when a check just started, decays for the extra bubble puff. */
  burstPuff: number;
  /** World direction locked at the moment of the check. */
  burstDir: THREE.Vector3;
  /** Speed cap of the lunge that is playing. 0 uses the power-tackle speed. */
  burstSpeedCap: number;
  /** Knockback of the lunge that is playing. 0 uses the power-tackle knock. */
  burstKnock: number;
  /** Ball pop speed of the lunge that is playing. 0 uses the default pop. */
  burstPop: number;
  /** Chance this lunge knocks a held ball loose. */
  burstPopChance: number;
  /** Bitmask of player ids this check has already hit. */
  checkMask: number;
  /** Seconds of ragdoll left from a shoulder check. Steering is ignored. */
  knockTime: number;
  /** Seconds of reduced swim control after a check. */
  staggerTime: number;
  /** 1 on a fresh hit, decays. The view flashes the body from this. */
  hitFlash: number;
  /** Bubbles the view still owes this swimmer for a hit. */
  hitBurst: number;
  /** Right-click held with empty hands: squared up, not yet reaching. */
  catchStance: boolean;
  /** Reach chosen for the swipe that is playing. */
  catchDir: 'high' | 'low' | 'left' | 'right' | 'centre';
  /** 1 when a grab swipe starts, falls to 0. The arms follow catchDir. */
  swipe: number;
  /** Squared up and reaching. Passes in the cone stick; a click deflects. */
  catchReady: boolean;
  /** Seconds left on the deflect slap. The view pushes the hands out. */
  deflectTime: number;
  /** Stub slots reserved for future 3v3 AI. */
  active: boolean;
  actionPose: ActionPose;
  /** Seconds left on a one-shot pose (claim / pass / shoot). */
  actionPoseTime: number;
  /** Full length of the current timed pose. The view plays a throw across it. */
  actionPoseDuration: number;
  /** Power captured when a pass or shot started. 0..1. */
  throwPosePower: number;
  /** Curve captured at release, about -1..1, so the follow-through can keep the wrist twist. */
  throwCurveRight: number;
  throwCurveUp: number;
  /** 0..1 while this player is winding up a pass, throw, or kick. */
  windup: number;
  windupKind: 'none' | 'shoot' | 'pass' | 'kick';
}

export interface BallState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  possession: PossessionState;
  ownerId: number | null;
  lastOwnerId: number | null;
  claimLock: number;
  trail: THREE.Vector3[];
  /** Scripted underwater lob. Null when the ball is free or held. */
  arc: BallArc | null;
}

/** Quadratic Bezier flight. `elapsed / duration` is the curve parameter. */
export interface BallArc {
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  elapsed: number;
  duration: number;
  /** Teammate the arc is delivering to, or null for a free shot. */
  receiverId: number | null;
  /** World units left to travel on `carryDir` after the curve reaches `p2`. */
  carryLeft: number;
  /** Unit direction of that follow-through. Null when `carryLeft` is 0. */
  carryDir: THREE.Vector3 | null;
  carrySpeed: number;
}

export interface MatchState {
  score: [number, number];
  statusMessage: string;
  resetTimer: number;
  paused: boolean;
}

export interface ChargeState {
  active: boolean;
  kind: 'shoot' | 'pass' | 'kick' | null;
  amount: number; // 0..1
}

export interface InputIntent {
  move: THREE.Vector3; // camera-relative desired thrust, magnitude 0..1
  lookDelta: { x: number; y: number };
  /**
   * Right stick, after the stick deadzone, about -1..1.
   * While a throw is held this is the curve, not a look rate.
   */
  aimStick?: { x: number; y: number };
  up: number; // -1..1 vertical
  sprint: boolean;
  /** Right mouse held: body stays on the camera aim and swim speed drops. */
  strafe: boolean;
  claim: boolean;
  drop: boolean;
  pass: boolean;
  shoot: boolean;
  shootHeld: boolean;
  /** F pressed, or gamepad B. A kick while squared up with the ball, otherwise a volley. */
  kick: boolean;
  kickHeld: boolean;
  /** Gamepad RB held long enough for a power tackle. */
  burstPower: boolean;
  /** Right-click press. Cancels a held throw, including the tap window. */
  aimCancel: boolean;
  /** Dive. Q, a second grab click, or Y / RB on a pad. */
  burst: boolean;
  /** Old hold-to-charge tackle. The dive does not use it. */
  tackleHeld: boolean;
  passHeld: boolean;
  zoomOut: boolean;
  /** Keyboard or gamepad edge. Toggles only when zoom hold mode is off. */
  zoomTogglePressed: boolean;
  /** Middle mouse press. Always toggles the wide camera. */
  middleZoomPressed: boolean;
  /** Wheel notches, in world units. Positive lengthens the arc aim. */
  aimRangeDelta: number;
  /** Ask the teammate to pass now, or to cut harder if they don't have it. */
  callForPass: boolean;
  resetBall: boolean;
  /** R. Level the body to world up and keep the heading. */
  level: boolean;
  /** B. Toggle the ball camera. */
  ballCamToggle: boolean;
  toggleDev: boolean;
  /** Tab held. Free look around the swimmer until it is released. */
  orbitHeld?: boolean;
}
