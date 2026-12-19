import Peer, { type DataConnection } from 'peerjs';

export type NetMessage =
  | { type: 'hello'; name: string }
  | {
      type: 'game_init';
      hostColor: 'w' | 'b';
      timeControlId: string;
      pgn: string;
      fen: string;
      whiteMs: number;
      blackMs: number;
    }
  | {
      type: 'move';
      uci: string;
      ply: number;
      fenAfter: string;
      whiteMs: number;
      blackMs: number;
    }
  | { type: 'sync_request' }
  | {
      type: 'sync_state';
      pgn: string;
      fen: string;
      whiteMs: number;
      blackMs: number;
      active: 'w' | 'b' | null;
      hostColor: 'w' | 'b';
      timeControlId: string;
    }
  | { type: 'resign'; color: 'w' | 'b' }
  | { type: 'draw_offer' }
  | { type: 'draw_accept' }
  | { type: 'draw_decline' }
  | { type: 'rematch_offer' }
  | { type: 'rematch_accept'; newHostColor: 'w' | 'b' }
  | { type: 'chat'; text: string; sender: string; ts: number }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number };

export interface PeerCallbacks {
  onStatus: (status: 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error', detail?: string) => void;
  onMessage: (msg: NetMessage) => void;
}

const PEER_PREFIX = 'nebula-gambit-v1-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function sanitizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function buildInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  url.hash = '';
  return url.toString();
}

export class PeerMultiplayer {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: 'host' | 'guest' | null = null;
  private roomCode = '';
  private callbacks: PeerCallbacks;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private lastPongTs = 0;
  private destroyed = false;

  constructor(callbacks: PeerCallbacks) {
    this.callbacks = callbacks;
  }

  getRoomCode(): string {
    return this.roomCode;
  }

  getRole(): 'host' | 'guest' | null {
    return this.role;
  }

  isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  async createRoom(customCode?: string): Promise<string> {
    this.leave();
    this.destroyed = false;
    this.role = 'host';
    this.roomCode = sanitizeRoomCode(customCode || generateRoomCode(6));
    this.callbacks.onStatus('creating');

    return new Promise<string>((resolve, reject) => {
      const peerId = `${PEER_PREFIX}${this.roomCode.toLowerCase()}`;
      const peer = new Peer(peerId, {
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;

      let settled = false;
      peer.on('open', () => {
        if (this.destroyed) return;
        settled = true;
        this.callbacks.onStatus('waiting');
        resolve(this.roomCode);
      });

      peer.on('connection', (incoming) => {
        if (this.destroyed) {
          incoming.close();
          return;
        }
        // Replace stale connection from reconnect cleanly
        if (this.conn && this.conn.open && this.conn.peer !== incoming.peer) {
          incoming.close();
          return;
        }
        if (this.conn) {
          try {
            this.conn.close();
          } catch {
            // ignore
          }
        }
        this.attachConnection(incoming);
      });

      peer.on('disconnected', () => {
        if (this.destroyed) return;
        this.callbacks.onStatus('reconnecting');
        this.schedulePeerReconnect();
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        this.callbacks.onStatus('error', err.type || err.message);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });
  }

  async joinRoom(rawCode: string): Promise<void> {
    const code = sanitizeRoomCode(rawCode);
    if (code.length < 4) {
      throw new Error('INVALID_CODE');
    }

    this.leave();
    this.destroyed = false;
    this.role = 'guest';
    this.roomCode = code;
    this.callbacks.onStatus('connecting');

    return new Promise<void>((resolve, reject) => {
      const peer = new Peer({
        debug: 0,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        },
      });
      this.peer = peer;
      let settled = false;

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.callbacks.onStatus('error', 'ROOM_TIMEOUT');
          reject(new Error('ROOM_TIMEOUT'));
        }
      }, 15_000);

      peer.on('open', () => {
        if (this.destroyed) {
          window.clearTimeout(failTimer);
          return;
        }
        const hostId = `${PEER_PREFIX}${code.toLowerCase()}`;
        const conn = peer.connect(hostId, { reliable: true, serialization: 'json' });
        this.attachConnection(conn, () => {
          window.clearTimeout(failTimer);
          if (!settled) {
            settled = true;
            resolve();
          }
        });
      });

      peer.on('disconnected', () => {
        if (this.destroyed) return;
        this.callbacks.onStatus('reconnecting');
        this.schedulePeerReconnect();
      });

      peer.on('error', (err) => {
        if (this.destroyed) return;
        window.clearTimeout(failTimer);
        this.callbacks.onStatus('error', err.type || err.message);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });
  }

  send(msg: NetMessage): boolean {
    if (!this.conn || !this.conn.open) return false;
    try {
      this.conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  private attachConnection(conn: DataConnection, onOpen?: () => void): void {
    this.conn = conn;
    this.lastPongTs = Date.now();

    conn.on('open', () => {
      if (this.destroyed) return;
      this.lastPongTs = Date.now();
      this.startHeartbeat();
      this.callbacks.onStatus('connected');
      onOpen?.();
    });

    conn.on('data', (raw) => {
      if (this.destroyed) return;
      const msg = raw as NetMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;
      if (msg.type === 'ping') {
        this.send({ type: 'pong', ts: msg.ts });
        return;
      }
      if (msg.type === 'pong') {
        this.lastPongTs = Date.now();
        return;
      }
      this.callbacks.onMessage(msg);
    });

    conn.on('close', () => {
      this.stopHeartbeat();
      if (this.destroyed) return;
      this.callbacks.onStatus('disconnected');
      if (this.role === 'guest') {
        this.scheduleGuestRedial();
      }
    });

    conn.on('error', () => {
      if (this.destroyed) return;
      this.callbacks.onStatus('reconnecting');
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (!this.conn || !this.conn.open) return;
      this.send({ type: 'ping', ts: Date.now() });
      if (Date.now() - this.lastPongTs > 14_000) {
        this.callbacks.onStatus('reconnecting');
      }
    }, 4500);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private schedulePeerReconnect(): void {
    if (this.reconnectTimer !== null || this.destroyed) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || !this.peer || this.peer.destroyed) return;
      try {
        if (this.peer.disconnected) {
          this.peer.reconnect();
        }
      } catch {
        // ignore
      }
    }, 2000);
  }

  private scheduleGuestRedial(): void {
    if (this.reconnectTimer !== null || this.destroyed || !this.roomCode) return;
    this.callbacks.onStatus('reconnecting');
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || !this.peer || this.peer.destroyed || this.isConnected()) return;
      const hostId = `${PEER_PREFIX}${this.roomCode.toLowerCase()}`;
      try {
        const conn = this.peer.connect(hostId, { reliable: true, serialization: 'json' });
        this.attachConnection(conn, () => {
          this.send({ type: 'sync_request' });
        });
      } catch {
        // ignore
      }
    }, 2500);
  }

  leave(): void {
    this.destroyed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = null;
    this.roomCode = '';
    this.callbacks.onStatus('idle');
  }
}
