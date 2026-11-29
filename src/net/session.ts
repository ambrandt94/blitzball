import type { Simulation } from '../sim/Simulation';
import type { InputIntent } from '../game/types';
import type { PlayerProfile } from '../ui/playerProfile';
import { inviteLink, serverUrl, wsUrl } from './config';

export interface NetLook {
  name: string;
  tone: number;
  hair: string;
  hairColor: string;
  outfit: string;
  teamColor: string;
}

export interface NetMember {
  id: string;
  seat: number;
  name: string;
  look: NetLook;
  host: boolean;
}

interface SnapBody {
  seat: number | null;
  sim: number | null;
  p: number[];
  v: number[];
  f: number[];
}

interface Snap {
  ball: { p: number[]; v: number[] };
  ownerSeat: number | null;
  ownerSim: number | null;
  bodies: SnapBody[];
}

export function lookFromProfile(profile: PlayerProfile): NetLook {
  return {
    name: profile.name,
    tone: profile.tone,
    hair: profile.hair,
    hairColor: profile.hairColor,
    outfit: profile.outfit,
    teamColor: profile.teamColor,
  };
}

function fieldIds(sim: Simulation): number[] {
  return sim.players
    .filter((player) => player.active && player.role !== 'stub' && player.aiBehavior !== 'goalie')
    .map((player) => player.id)
    .sort((a, b) => a - b);
}

function vec(v: { x: number; y: number; z: number }): number[] {
  return [round(v.x), round(v.y), round(v.z)];
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export class NetSession {
  isHost = false;
  seat = 0;
  code = '';
  members: NetMember[] = [];
  onRoster: (members: NetMember[]) => void = () => {};
  onClosed: (reason: string) => void = () => {};
  private ws: WebSocket | null = null;
  private latest: Snap | null = null;
  private states = new Map<number, { p: number[]; v: number[]; f: number[]; claim: boolean; toss: number[] | null }>();
  private driven = new Set<number>();
  private lastSend = 0;
  private closed = false;

  private http: string;

  constructor(http: string) {
    this.http = http;
  }

  get invite(): string {
    return inviteLink(this.code);
  }

  static async create(name: string, isPublic: boolean, look: NetLook): Promise<NetSession> {
    const http = serverUrl();
    const response = await fetch(`${http}/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, isPublic }),
    });
    if (!response.ok) throw new Error('Could not create a room');
    const body = (await response.json()) as { code: string };
    const session = new NetSession(http);
    await session.connect(body.code, look);
    return session;
  }

  static async join(code: string, look: NetLook): Promise<NetSession> {
    const session = new NetSession(serverUrl());
    await session.connect(code.toUpperCase(), look);
    return session;
  }

  static async list(): Promise<{ code: string; name: string; players: number; max: number }[]> {
    const response = await fetch(`${serverUrl()}/rooms`);
    if (!response.ok) return [];
    const body = (await response.json()) as { rooms?: { code: string; name: string; players: number; max: number }[] };
    return body.rooms ?? [];
  }

  close(): void {
    this.closed = true;
    this.ws?.close();
  }

  beforeStep(sim: Simulation): void {
    if (!this.isHost) return;
    const ids = fieldIds(sim);
    const live = new Set<number>();
    for (const [seat, state] of this.states) {
      const id = this.simIdFor(seat, ids);
      if (id < 0) continue;
      live.add(id);
      sim.pushRemote(id, { p: state.p, v: state.v, f: state.f }, state.claim, state.toss);
      state.claim = false;
      state.toss = null;
    }
    for (const id of this.driven) {
      if (!live.has(id)) sim.markRemote(id, false);
    }
    this.driven = live;
  }

  afterStep(sim: Simulation, intent: InputIntent): void {
    const now = performance.now();
    if (this.isHost) {
      if (now - this.lastSend > 50) {
        this.lastSend = now;
        this.sendSnap(sim);
      }
      return;
    }
    if (this.latest) this.paint(sim);
    if (now - this.lastSend > 50) {
      this.lastSend = now;
      this.sendState(sim, intent);
    }
  }

  private async connect(code: string, look: NetLook): Promise<void> {
    this.code = code;
    const ws = new WebSocket(wsUrl(this.http, code));
    this.ws = ws;
    await new Promise<void>((resolve, reject) => {
      let opened = false;
      ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ t: 'hello', name: look.name, look }));
      });
      ws.addEventListener('message', (event) => {
        const data = JSON.parse(String(event.data)) as Record<string, unknown>;
        this.take(data);
        if (!opened && data.t === 'welcome') {
          opened = true;
          resolve();
        }
      });
      ws.addEventListener('error', () => {
        if (!opened) reject(new Error('Could not join that room'));
      });
      ws.addEventListener('close', () => {
        if (!opened) reject(new Error('Could not join that room'));
        else if (!this.closed) this.onClosed('The room closed');
      });
    });
  }

  private take(data: Record<string, unknown>): void {
    if (data.t === 'welcome' || data.t === 'roster') {
      this.members = (data.members as NetMember[]) ?? this.members;
      if (data.t === 'welcome') {
        this.seat = Number(data.seat) || 0;
        this.isHost = data.host === true;
        this.code = String(data.code || this.code);
      }
      if (data.t === 'roster') {
        const me = this.members.find((member) => member.seat === this.seat);
        if (me) this.isHost = me.host;
        const seats = new Set(this.members.map((member) => member.seat));
        for (const seat of [...this.states.keys()]) {
          if (!seats.has(seat)) this.states.delete(seat);
        }
      }
      this.onRoster(this.members);
      return;
    }
    if (data.t === 'promote') {
      this.isHost = true;
      this.onRoster(this.members);
      return;
    }
    if (data.t === 'snap' && !this.isHost) {
      this.latest = {
        ball: data.ball as Snap['ball'],
        ownerSeat: (data.ownerSeat as number | null) ?? null,
        ownerSim: (data.ownerSim as number | null) ?? null,
        bodies: (data.bodies as SnapBody[]) ?? [],
      };
      return;
    }
    if (data.t === 'state' && this.isHost) {
      const seat = Number(data.seat);
      const prev = this.states.get(seat);
      this.states.set(seat, {
        p: data.p as number[],
        v: data.v as number[],
        f: data.f as number[],
        claim: Boolean(data.claim) || Boolean(prev?.claim),
        toss: (data.toss as number[] | null) ?? prev?.toss ?? null,
      });
    }
  }

  private sendSnap(sim: Simulation): void {
    const ids = fieldIds(sim);
    const mine = new Set<number>();
    const bodies: SnapBody[] = [];
    const human = sim.getHuman();
    bodies.push({ seat: this.seat, sim: human.id, p: vec(human.position), v: vec(human.velocity), f: vec(human.facing) });
    mine.add(human.id);
    for (const [seat] of this.states) {
      const id = this.simIdFor(seat, ids);
      const player = sim.players.find((item) => item.id === id);
      if (!player) continue;
      bodies.push({ seat, sim: id, p: vec(player.position), v: vec(player.velocity), f: vec(player.facing) });
      mine.add(id);
    }
    let ownerSeat: number | null = null;
    let ownerSim: number | null = null;
    if (sim.ball.ownerId != null) {
      if (sim.ball.ownerId === human.id) ownerSeat = this.seat;
      else {
        ownerSim = sim.ball.ownerId;
        for (const [seat] of this.states) {
          if (this.simIdFor(seat, ids) === sim.ball.ownerId) ownerSeat = seat;
        }
      }
    }
    for (const id of ids) {
      if (mine.has(id)) continue;
      const player = sim.players.find((item) => item.id === id);
      if (!player) continue;
      bodies.push({ seat: null, sim: id, p: vec(player.position), v: vec(player.velocity), f: vec(player.facing) });
    }
    this.ws?.send(
      JSON.stringify({
        t: 'snap',
        ball: { p: vec(sim.ball.position), v: vec(sim.ball.velocity) },
        ownerSeat,
        ownerSim,
        bodies,
      }),
    );
  }

  private sendState(sim: Simulation, intent: InputIntent): void {
    const human = sim.getHuman();
    let toss: number[] | null = null;
    if ((intent.shoot || intent.pass) && human.hasBall) {
      const speed = intent.pass ? 16 : 22;
      toss = [round(human.facing.x * speed), round(human.facing.y * speed), round(human.facing.z * speed)];
    }
    this.ws?.send(
      JSON.stringify({
        t: 'state',
        p: vec(human.position),
        v: vec(human.velocity),
        f: vec(human.facing),
        claim: intent.claim,
        toss,
      }),
    );
  }

  private paint(sim: Simulation): void {
    const snap = this.latest;
    if (!snap) return;
    const ids = fieldIds(sim);
    const ownerId =
      snap.ownerSeat == null ? snap.ownerSim : snap.ownerSeat === this.seat ? ids[0]! : this.simIdFor(snap.ownerSeat, ids);
    const bodies = snap.bodies
      .filter((body) => body.seat !== this.seat)
      .map((body) => ({
        id: body.seat == null ? (body.sim ?? -1) : this.simIdFor(body.seat, ids),
        p: body.p,
        v: body.v,
        f: body.f,
      }))
      .filter((body) => body.id >= 0);
    sim.applyNetPose(snap.ball, ownerId != null && ownerId >= 0 ? ownerId : null, bodies);
  }

  simIdFor(seat: number, ids: number[]): number {
    if (seat === this.seat) return ids[0] ?? -1;
    const others = this.members.map((member) => member.seat).filter((item) => item !== this.seat).sort((a, b) => a - b);
    const index = others.indexOf(seat);
    return ids[index + 1] ?? -1;
  }

  displayId(seat: number, sim: Simulation): number {
    return this.simIdFor(seat, fieldIds(sim));
  }
}
