import { inviteLink, serverUrl, setServerUrl } from '../net/config';
import { lookFromProfile, NetSession, type NetMember } from '../net/session';
import { loadPlayerProfile } from './playerProfile';

export class RoomBrowser {
  private timer = 0;
  private body: HTMLElement | null = null;
  private list: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private codeInput: HTMLInputElement | null = null;

  private onMatch: (session: NetSession) => void;

  constructor(onMatch: (session: NetSession) => void) {
    this.onMatch = onMatch;
  }

  mount(page: HTMLElement): void {
    this.body = document.createElement('div');
    page.append(this.body);
    this.body.append(heading('Online'), note('A public room is listed. A private room is join-by-code only.'));

    const server = document.createElement('input');
    server.className = 'front-name';
    server.value = serverUrl();
    server.spellcheck = false;
    server.setAttribute('aria-label', 'Server');
    server.addEventListener('change', () => setServerUrl(server.value));
    this.body.append(labelRow('Server', server));

    const name = document.createElement('input');
    name.className = 'front-name';
    name.value = 'Evening skate';
    name.maxLength = 24;
    name.setAttribute('aria-label', 'Room name');
    const pub = document.createElement('input');
    pub.type = 'checkbox';
    pub.checked = true;
    const pubRow = document.createElement('label');
    pubRow.className = 'front-check';
    pubRow.append(pub, document.createTextNode(' Public room'));
    const create = choice('Create room', () => {
      void this.create(name.value, pub.checked);
    });
    this.body.append(labelRow('Name', name), pubRow, create);

    this.codeInput = document.createElement('input');
    this.codeInput.className = 'front-name';
    this.codeInput.maxLength = 6;
    this.codeInput.placeholder = 'CODE';
    this.codeInput.setAttribute('aria-label', 'Room code');
    const join = choice('Join code', () => {
      void this.join(this.codeInput?.value ?? '');
    });
    this.body.append(labelRow('Code', this.codeInput), join);

    this.list = document.createElement('div');
    this.body.append(heading('Public rooms'), this.list);
    this.status = note('');
    this.body.append(this.status);
  }

  start(): void {
    void this.refresh();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => void this.refresh(), 2000);
  }

  stop(): void {
    window.clearInterval(this.timer);
  }

  prefill(code: string): void {
    if (this.codeInput) this.codeInput.value = code.toUpperCase();
    void this.join(code);
  }

  private async refresh(): Promise<void> {
    if (!this.list) return;
    let rooms: { code: string; name: string; players: number; max: number }[] = [];
    try {
      rooms = await NetSession.list();
    } catch {
      this.setStatus('The room server is not reachable.');
      return;
    }
    this.list.replaceChildren();
    if (rooms.length === 0) {
      this.list.append(note('No public rooms yet.'));
      return;
    }
    for (const room of rooms) {
      const button = choice(`${room.name} · ${room.players}/${room.max} · ${room.code}`, () => {
        void this.join(room.code);
      });
      this.list.append(button);
    }
  }

  private async create(name: string, isPublic: boolean): Promise<void> {
    this.setStatus('Creating…');
    try {
      const session = await NetSession.create(name || 'Room', isPublic, lookFromProfile(loadPlayerProfile()));
      this.enter(session);
    } catch (err) {
      this.setStatus(err instanceof Error ? err.message : 'Could not create a room');
    }
  }

  private async join(code: string): Promise<void> {
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length < 4 || cleaned.length > 6) {
      this.setStatus('Codes are 4 to 6 characters.');
      return;
    }
    this.setStatus('Joining…');
    try {
      const session = await NetSession.join(cleaned, lookFromProfile(loadPlayerProfile()));
      this.enter(session);
    } catch (err) {
      this.setStatus(err instanceof Error ? err.message : 'Could not join that room');
    }
  }

  private enter(session: NetSession): void {
    this.stop();
    this.showLobby(session);
  }

  private showLobby(session: NetSession): void {
    if (!this.body) return;
    const box = document.createElement('div');
    const people = note('');
    const paint = (members: NetMember[]) => {
      people.textContent = members.map((member) => `${member.name}${member.host ? ' (host)' : ''}`).join(' · ') || 'Waiting';
    };
    paint(session.members);
    session.onRoster = paint;
    const link = document.createElement('input');
    link.className = 'front-name';
    link.readOnly = true;
    link.value = inviteLink(session.code);
    box.append(
      heading(session.code),
      note(session.isHost ? 'You are the host. Friends can join, then you both drop into the match.' : 'Connected.'),
      labelRow('Invite', link),
      people,
      choice('Enter match', () => this.onMatch(session)),
    );
    this.body.replaceChildren(box);
  }

  private setStatus(text: string): void {
    if (this.status) this.status.textContent = text;
  }
}

function heading(text: string): HTMLElement {
  const h = document.createElement('h1');
  h.textContent = text;
  return h;
}

function note(text: string): HTMLElement {
  const p = document.createElement('p');
  p.className = 'front-note';
  p.textContent = text;
  return p;
}

function choice(text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'front-choice';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function labelRow(label: string, field: HTMLElement): HTMLElement {
  const row = document.createElement('label');
  row.className = 'front-cycle';
  const name = document.createElement('span');
  name.textContent = label;
  row.append(name, field);
  return row;
}
