export interface Env {
  ROOMS: DurableObjectNamespace;
  LOBBY: DurableObjectNamespace;
}

type Look = { name: string; tone: number; hair: string; hairColor: string; outfit: string; teamColor: string };
type Member = { id: string; seat: number; name: string; look: Look; host: boolean };
type Meta = { code: string; name: string; isPublic: boolean };

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function cors(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return new Response(res.body, { status: res.status, headers });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeCode(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    const url = new URL(request.url);
    const lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    if (url.pathname === '/rooms' && request.method === 'GET') return cors(await lobby.fetch(request));
    if (url.pathname === '/rooms' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { name?: string; isPublic?: boolean };
      const code = makeCode();
      const room = env.ROOMS.get(env.ROOMS.idFromName(code));
      const created = await room.fetch(
        new Request(new URL('/create', url.origin), {
          method: 'POST',
          body: JSON.stringify({
            code,
            name: String(body.name || 'Room').slice(0, 24),
            isPublic: body.isPublic !== false,
          }),
        }),
      );
      return cors(created);
    }
    const match = url.pathname.match(/^\/rooms\/([A-Za-z0-9]{4,6})(\/ws)?$/);
    if (!match) return cors(json({ error: 'not found' }, 404));
    const code = match[1]!.toUpperCase();
    const room = env.ROOMS.get(env.ROOMS.idFromName(code));
    if (match[2]) return room.fetch(request);
    return cors(await room.fetch(request));
  },
};

export class LobbyDO {
  private rooms = new Map<string, { name: string; players: number; max: number }>();

  constructor(private ctx: DurableObjectState) {
    void ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Record<string, { name: string; players: number; max: number }>>('rooms');
      if (!saved) return;
      for (const [code, room] of Object.entries(saved)) this.rooms.set(code, room);
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      return json({ rooms: [...this.rooms.entries()].map(([code, room]) => ({ code, ...room })) });
    }
    const body = (await request.json().catch(() => ({}))) as {
      code?: string;
      name?: string;
      players?: number;
      remove?: boolean;
    };
    const code = String(body.code || '').toUpperCase();
    if (!code) return json({ error: 'code' }, 400);
    if (body.remove || (body.players ?? 1) <= 0) this.rooms.delete(code);
    else this.rooms.set(code, { name: String(body.name || 'Room').slice(0, 24), players: body.players ?? 1, max: 6 });
    await this.ctx.storage.put('rooms', Object.fromEntries(this.rooms));
    return json({ ok: true });
  }
}

export class RoomDO {
  private meta: Meta | null = null;
  private hostId = '';

  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {
    void ctx.blockConcurrencyWhile(async () => {
      this.meta = (await ctx.storage.get<Meta>('meta')) ?? null;
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/create' && request.method === 'POST') {
      const body = (await request.json()) as Meta;
      this.meta = { code: body.code.toUpperCase(), name: body.name.slice(0, 24), isPublic: body.isPublic !== false };
      await this.ctx.storage.put('meta', this.meta);
      return json({ code: this.meta.code, name: this.meta.name, isPublic: this.meta.isPublic });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      if (!this.meta) return json({ error: 'no such room' }, 404);
      return json({ code: this.meta.code, name: this.meta.name, players: this.members().length });
    }
    if (!this.meta) return new Response('no such room', { status: 404 });
    if (this.members().length >= 6) return new Response('room full', { status: 409 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ id: crypto.randomUUID(), seat: this.nextSeat(), name: 'Player', look: null, ready: false });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message)) as Record<string, unknown>;
    } catch {
      return;
    }
    const self = this.attachment(ws);
    if (data.t === 'hello') {
      self.name = String(data.name || 'Player').slice(0, 18) || 'Player';
      self.look = data.look ?? null;
      self.ready = true;
      ws.serializeAttachment(self);
      if (!this.hostId) this.hostId = self.id;
      this.send(ws, { t: 'welcome', you: self.id, seat: self.seat, host: this.hostId === self.id, code: this.meta?.code, members: this.members() });
      this.broadcast({ t: 'roster', members: this.members(), hostId: this.hostId });
      await this.publish(this.members().length);
      return;
    }
    if (!self.ready) return;
    if (data.t === 'snap' && self.id === this.hostId) {
      this.broadcast({ ...data, t: 'snap' }, ws);
      return;
    }
    if (data.t === 'state' && self.id !== this.hostId) {
      const host = this.socket(this.hostId);
      if (host) this.send(host, { ...data, t: 'state', seat: self.seat });
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const self = this.attachment(ws);
    const wasHost = self.id === this.hostId;
    const remaining = this.ctx.getWebSockets().filter((socket) => socket !== ws);
    if (wasHost) {
      const next = remaining[0] ? this.attachment(remaining[0]) : null;
      this.hostId = next?.id ?? '';
      if (remaining[0] && next) this.send(remaining[0], { t: 'promote' });
    }
    const members = remaining.map((socket) => {
      const item = this.attachment(socket);
      return { id: item.id, seat: item.seat, name: item.name, look: item.look, host: item.id === this.hostId };
    });
    for (const socket of remaining) this.send(socket, { t: 'roster', members, hostId: this.hostId, left: self.seat });
    const count = remaining.length;
    if (count === 0) {
      this.hostId = '';
      if (this.meta?.isPublic) await this.publish(0);
      return;
    }
    if (this.meta?.isPublic) await this.publish(count);
  }

  private members(): Member[] {
    return this.ctx.getWebSockets().map((socket) => {
      const item = this.attachment(socket);
      return { id: item.id, seat: item.seat, name: item.name, look: (item.look as Look) ?? { name: item.name, tone: 2, hair: 'arc_bob', hairColor: 'brown', outfit: 'onepiece', teamColor: '#1c6fe0' }, host: item.id === this.hostId };
    });
  }

  private nextSeat(): number {
    const taken = new Set(this.members().map((member) => member.seat));
    for (let seat = 0; seat < 6; seat++) if (!taken.has(seat)) return seat;
    return 0;
  }

  private attachment(ws: WebSocket): { id: string; seat: number; name: string; look: unknown; ready: boolean } {
    return (ws.deserializeAttachment() as { id: string; seat: number; name: string; look: unknown; ready: boolean }) ?? {
      id: '',
      seat: 0,
      name: 'Player',
      look: null,
      ready: false,
    };
  }

  private socket(id: string): WebSocket | null {
    return this.ctx.getWebSockets().find((socket) => this.attachment(socket).id === id) ?? null;
  }

  private send(ws: WebSocket, body: unknown): void {
    try {
      ws.send(JSON.stringify(body));
    } catch {
      // The socket is already closing.
    }
  }

  private broadcast(body: unknown, except?: WebSocket): void {
    const text = JSON.stringify(body);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try {
        socket.send(text);
      } catch {
        // Ignore a socket that closed mid-send.
      }
    }
  }

  private async publish(players: number): Promise<void> {
    if (!this.meta) return;
    const lobby = this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby'));
    await lobby.fetch(
      new Request('https://lobby/rooms', {
        method: 'POST',
        body: JSON.stringify({
          code: this.meta.code,
          name: this.meta.name,
          players,
          remove: players <= 0 || !this.meta.isPublic,
        }),
      }),
    );
  }
}
