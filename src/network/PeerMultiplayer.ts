import Peer, { type DataConnection } from 'peerjs';
import { MqttRoomClient } from './MqttRoomClient';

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

type WirePacket =
  | { v: 2; kind: 'app'; from: string; seq: number; payload: NetMessage }
  | { v: 2; kind: 'join_req'; from: string }
  | { v: 2; kind: 'join_ack'; from: string }
  | { v: 2; kind: 'rtc_offer'; from: string; sdp: RTCSessionDescriptionInit }
  | { v: 2; kind: 'rtc_answer'; from: string; sdp: RTCSessionDescriptionInit }
  | { v: 2; kind: 'rtc_ice'; from: string; candidate: RTCIceCandidateInit };

export interface PeerCallbacks {
  onStatus: (
    status: 'idle' | 'creating' | 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error',
    detail?: string
  ) => void;
  onMessage: (msg: NetMessage) => void;
}

const PEER_PREFIX = 'nebula-gambit-v1-';
const MQTT_TOPIC_PREFIX = 'nebula-gambit/r2/';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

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

/**
 * Resilient 3-layer serverless 1v1 multiplayer transport designed for GitHub Pages:
 *   1. PeerJS Cloud WebRTC (0.peerjs.com) — runs in parallel, non-fatal if blocked/down.
 *   2. Native WebRTC P2P DataChannel signaled over multi-broker MQTT WSS (EMQX + HiveMQ).
 *   3. Encrypted TLS MQTT WSS room relay fallback — starts game immediately and seamlessly
 *      handles symmetric mobile/ISP NATs where direct UDP WebRTC cannot punch through.
 *
 * Every application message carries a monotonic sequence ID (`from:seq`) for strict
 * deduplication across redundant transports.
 */
export class PeerMultiplayer {
  private peer: Peer | null = null;
  private peerConn: DataConnection | null = null;
  private mqtt: MqttRoomClient | null = null;
  private rtcPc: RTCPeerConnection | null = null;
  private rtcDc: RTCDataChannel | null = null;

  private role: 'host' | 'guest' | null = null;
  private roomCode = '';
  private clientId = '';
  private remoteClientId = '';
  private outSeq = 0;
  private seenIds: string[] = [];
  private seenSet = new Set<string>();

  private callbacks: PeerCallbacks;
  private pingTimer: number | null = null;
  private joinRetryTimer: number | null = null;
  private lastPongTs = 0;
  private peerConnected = false;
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
    return this.peerConnected;
  }

  getTransportLabel(): 'webrtc' | 'relay' | 'none' {
    if ((this.peerConn && this.peerConn.open) || (this.rtcDc && this.rtcDc.readyState === 'open')) {
      return 'webrtc';
    }
    if (this.peerConnected && this.mqtt?.hasReadyBroker()) {
      return 'relay';
    }
    return 'none';
  }

  async createRoom(customCode?: string): Promise<string> {
    this.leave();
    this.destroyed = false;
    this.role = 'host';
    this.roomCode = sanitizeRoomCode(customCode || generateRoomCode(6));
    this.clientId = `h-${Math.random().toString(36).slice(2, 10)}`;
    this.callbacks.onStatus('creating');

    const topic = `${MQTT_TOPIC_PREFIX}${this.roomCode}`;
    const mqtt = new MqttRoomClient(topic, this.clientId, (raw) => this.handleMqttPayload(raw));
    this.mqtt = mqtt;

    // Launch PeerJS in parallel as non-fatal optional transport
    const peerReady = this.startPeerJsHost(this.roomCode);
    const mqttReady = mqtt.waitReady(9000);

    // Succeed as soon as ANY signaling transport comes online (PeerJS OR EMQX OR HiveMQ)
    const ok = await new Promise<boolean>((resolve) => {
      let settled = false;
      let finished = 0;
      const onDone = (success: boolean) => {
        if (settled) return;
        if (success) {
          settled = true;
          resolve(true);
          return;
        }
        finished++;
        if (finished >= 2) {
          settled = true;
          resolve(false);
        }
      };
      void mqttReady.then(onDone);
      void peerReady.then(onDone);
      window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(mqtt.hasReadyBroker() || Boolean(this.peer && !this.peer.destroyed && this.peer.open));
        }
      }, 9500);
    });

    if (this.destroyed) {
      throw new Error('CANCELLED');
    }

    if (!ok) {
      this.leave();
      this.callbacks.onStatus('error', 'SIGNALING_UNAVAILABLE');
      throw new Error('SIGNALING_UNAVAILABLE');
    }

    this.callbacks.onStatus('waiting');
    return this.roomCode;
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
    this.clientId = `g-${Math.random().toString(36).slice(2, 10)}`;
    this.callbacks.onStatus('connecting');

    const topic = `${MQTT_TOPIC_PREFIX}${code}`;
    const mqtt = new MqttRoomClient(topic, this.clientId, (raw) => this.handleMqttPayload(raw));
    this.mqtt = mqtt;

    return new Promise<void>((resolve, reject) => {
      let settled = false;

      const finishOk = () => {
        if (settled || this.destroyed) return;
        settled = true;
        window.clearTimeout(failTimer);
        this.stopJoinRetry();
        resolve();
      };

      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.stopJoinRetry();
          this.callbacks.onStatus('error', 'ROOM_TIMEOUT');
          reject(new Error('ROOM_TIMEOUT'));
        }
      }, 15_000);

      // Watch for connected transition from EITHER MQTT handshake or PeerJS WebRTC
      const origOnConnected = this.onGuestConnected;
      this.onGuestConnected = () => {
        origOnConnected?.();
        finishOk();
      };

      // 1. Start MQTT join handshake immediately once any broker subscribes
      void mqtt.waitReady(9000).then((ready) => {
        if (!ready || this.destroyed || settled) return;
        const sendReq = () => {
          if (this.destroyed || this.peerConnected) {
            this.stopJoinRetry();
            return;
          }
          this.sendWireOverMqtt({ v: 2, kind: 'join_req', from: this.clientId });
        };
        sendReq();
        this.joinRetryTimer = window.setInterval(sendReq, 1200);
      });

      // 2. Simultaneously attempt PeerJS direct connect (non-fatal if PeerJS cloud is unreachable)
      this.startPeerJsGuest(code, finishOk);
    });
  }

  private onGuestConnected: (() => void) | null = null;

  send(msg: NetMessage): boolean {
    if (this.destroyed) return false;
    const envelope: WirePacket = {
      v: 2,
      kind: 'app',
      from: this.clientId,
      seq: ++this.outSeq,
      payload: msg,
    };

    let sent = false;

    // Prefer open direct WebRTC DataChannel (native or PeerJS)
    if (this.rtcDc && this.rtcDc.readyState === 'open') {
      try {
        this.rtcDc.send(JSON.stringify(envelope));
        sent = true;
      } catch {
        // fallback below
      }
    } else if (this.peerConn && this.peerConn.open) {
      try {
        this.peerConn.send(envelope);
        sent = true;
      } catch {
        // fallback below
      }
    }

    // Always fall back to MQTT WSS relay if WebRTC isn't open (or send critical messages redundantly)
    if (!sent || msg.type === 'game_init' || msg.type === 'sync_state') {
      if (this.sendWireOverMqtt(envelope)) {
        sent = true;
      }
    }

    return sent;
  }

  private sendWireOverMqtt(pkt: WirePacket): boolean {
    if (!this.mqtt) return false;
    return this.mqtt.publish(JSON.stringify(pkt));
  }

  private startPeerJsHost(code: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve(ok);
      };
      const timer = window.setTimeout(() => finish(false), 6000);

      try {
        const peerId = `${PEER_PREFIX}${code.toLowerCase()}`;
        const peer = new Peer(peerId, { debug: 0, config: RTC_CONFIG });
        this.peer = peer;

        peer.on('open', () => {
          if (this.destroyed) return;
          finish(true);
        });

        peer.on('connection', (incoming) => {
          if (this.destroyed) {
            incoming.close();
            return;
          }
          if (this.peerConn && this.peerConn.open && this.peerConn.peer !== incoming.peer) {
            incoming.close();
            return;
          }
          this.attachPeerJsConnection(incoming);
        });

        peer.on('error', () => {
          // Non-fatal: multi-broker MQTT WSS handles signaling & fallback seamlessly
          finish(false);
        });
      } catch {
        finish(false);
      }
    });
  }

  private startPeerJsGuest(code: string, onConnected: () => void): void {
    try {
      const peer = new Peer({ debug: 0, config: RTC_CONFIG });
      this.peer = peer;

      peer.on('open', () => {
        if (this.destroyed) return;
        const hostId = `${PEER_PREFIX}${code.toLowerCase()}`;
        try {
          const conn = peer.connect(hostId, { reliable: true, serialization: 'json' });
          this.attachPeerJsConnection(conn, onConnected);
        } catch {
          // MQTT fallback handles connection cleanly
        }
      });

      peer.on('error', () => {
        // Non-fatal: MQTT WSS handles signaling & fallback
      });
    } catch {
      // ignore
    }
  }

  private attachPeerJsConnection(conn: DataConnection, onOpen?: () => void): void {
    this.peerConn = conn;
    conn.on('open', () => {
      if (this.destroyed) return;
      this.markConnected();
      onOpen?.();
    });
    conn.on('data', (raw) => {
      if (this.destroyed) return;
      if (raw && typeof raw === 'object') {
        const maybe = raw as Partial<WirePacket> & { type?: string };
        if (maybe.v === 2 && maybe.kind === 'app' && maybe.payload) {
          this.handleAppEnvelope(maybe as Extract<WirePacket, { kind: 'app' }>);
        } else if (typeof maybe.type === 'string') {
          this.dispatchNetMessage(raw as NetMessage);
        }
      }
    });
    conn.on('close', () => {
      if (this.peerConn === conn) this.peerConn = null;
      this.checkDisconnected();
    });
  }

  private handleMqttPayload(raw: string): void {
    if (this.destroyed) return;
    let pkt: WirePacket;
    try {
      pkt = JSON.parse(raw) as WirePacket;
    } catch {
      return;
    }
    if (!pkt || pkt.v !== 2 || pkt.from === this.clientId) return;

    switch (pkt.kind) {
      case 'join_req': {
        if (this.role !== 'host') return;
        const isNewPeer = Boolean(this.remoteClientId && this.remoteClientId !== pkt.from);
        this.remoteClientId = pkt.from;
        this.sendWireOverMqtt({ v: 2, kind: 'join_ack', from: this.clientId });
        if (!this.peerConnected) {
          this.markConnected();
          void this.initiateNativeWebRtcOffer();
        } else if (isNewPeer) {
          // Guest refreshed/reconnected — trigger host sync_state push
          this.callbacks.onStatus('connected');
          void this.initiateNativeWebRtcOffer();
        }
        break;
      }
      case 'join_ack': {
        if (this.role !== 'guest') return;
        this.remoteClientId = pkt.from;
        this.stopJoinRetry();
        const wasConnected = this.peerConnected;
        this.markConnected();
        if (!wasConnected) {
          this.onGuestConnected?.();
          this.onGuestConnected = null;
        }
        break;
      }
      case 'rtc_offer': {
        if (this.role !== 'guest') return;
        void this.handleNativeRtcOffer(pkt.sdp);
        break;
      }
      case 'rtc_answer': {
        if (this.role !== 'host' || !this.rtcPc) return;
        if (this.rtcPc.signalingState === 'have-local-offer') {
          void this.rtcPc.setRemoteDescription(new RTCSessionDescription(pkt.sdp)).catch(() => undefined);
        }
        break;
      }
      case 'rtc_ice': {
        if (!this.rtcPc) return;
        void this.rtcPc.addIceCandidate(new RTCIceCandidate(pkt.candidate)).catch(() => undefined);
        break;
      }
      case 'app': {
        this.handleAppEnvelope(pkt);
        break;
      }
    }
  }

  private async initiateNativeWebRtcOffer(): Promise<void> {
    if (this.destroyed || typeof RTCPeerConnection === 'undefined') return;
    this.closeNativeRtc();
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      this.rtcPc = pc;
      const dc = pc.createDataChannel('nebula-chess', { ordered: true });
      this.attachNativeDataChannel(dc);

      pc.onicecandidate = (e) => {
        if (e.candidate && !this.destroyed) {
          this.sendWireOverMqtt({
            v: 2,
            kind: 'rtc_ice',
            from: this.clientId,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (!this.destroyed && pc.localDescription) {
        this.sendWireOverMqtt({
          v: 2,
          kind: 'rtc_offer',
          from: this.clientId,
          sdp: pc.localDescription.toJSON(),
        });
      }
    } catch {
      // Non-fatal: WSS relay remains active
    }
  }

  private async handleNativeRtcOffer(sdp: RTCSessionDescriptionInit): Promise<void> {
    if (this.destroyed || typeof RTCPeerConnection === 'undefined') return;
    this.closeNativeRtc();
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      this.rtcPc = pc;

      pc.ondatachannel = (ev) => {
        this.attachNativeDataChannel(ev.channel);
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && !this.destroyed) {
          this.sendWireOverMqtt({
            v: 2,
            kind: 'rtc_ice',
            from: this.clientId,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (!this.destroyed && pc.localDescription) {
        this.sendWireOverMqtt({
          v: 2,
          kind: 'rtc_answer',
          from: this.clientId,
          sdp: pc.localDescription.toJSON(),
        });
      }
    } catch {
      // Non-fatal: WSS relay remains active
    }
  }

  private attachNativeDataChannel(dc: RTCDataChannel): void {
    this.rtcDc = dc;
    dc.onmessage = (ev) => {
      if (this.destroyed || typeof ev.data !== 'string') return;
      try {
        const pkt = JSON.parse(ev.data) as WirePacket;
        if (pkt && pkt.v === 2 && pkt.kind === 'app') {
          this.handleAppEnvelope(pkt);
        }
      } catch {
        // ignore
      }
    };
    dc.onclose = () => {
      if (this.rtcDc === dc) this.rtcDc = null;
    };
  }

  private closeNativeRtc(): void {
    if (this.rtcDc) {
      try {
        this.rtcDc.close();
      } catch {
        // ignore
      }
      this.rtcDc = null;
    }
    if (this.rtcPc) {
      try {
        this.rtcPc.close();
      } catch {
        // ignore
      }
      this.rtcPc = null;
    }
  }

  private handleAppEnvelope(pkt: Extract<WirePacket, { kind: 'app' }>): void {
    if (pkt.from === this.clientId) return;
    const dedupeKey = `${pkt.from}:${pkt.seq}`;
    if (this.seenSet.has(dedupeKey)) return;
    this.seenSet.add(dedupeKey);
    this.seenIds.push(dedupeKey);
    if (this.seenIds.length > 256) {
      const oldest = this.seenIds.shift();
      if (oldest) this.seenSet.delete(oldest);
    }
    this.lastPongTs = Date.now();
    this.dispatchNetMessage(pkt.payload);
  }

  private dispatchNetMessage(msg: NetMessage): void {
    if (msg.type === 'ping') {
      this.send({ type: 'pong', ts: msg.ts });
      return;
    }
    if (msg.type === 'pong') {
      this.lastPongTs = Date.now();
      return;
    }
    this.callbacks.onMessage(msg);
  }

  private markConnected(): void {
    this.lastPongTs = Date.now();
    const already = this.peerConnected;
    this.peerConnected = true;
    this.startHeartbeat();
    if (!already) {
      this.callbacks.onStatus('connected');
    }
  }

  private checkDisconnected(): void {
    const hasLiveChannel =
      Boolean(this.peerConn?.open) ||
      this.rtcDc?.readyState === 'open' ||
      Boolean(this.mqtt?.hasReadyBroker());
    if (!hasLiveChannel && this.peerConnected && !this.destroyed) {
      this.callbacks.onStatus('reconnecting');
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.destroyed || !this.peerConnected) return;
      this.send({ type: 'ping', ts: Date.now() });
      if (Date.now() - this.lastPongTs > 16_000) {
        this.callbacks.onStatus('reconnecting');
        if (this.role === 'guest') {
          this.sendWireOverMqtt({ v: 2, kind: 'join_req', from: this.clientId });
          this.send({ type: 'sync_request' });
        }
      }
    }, 4500);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private stopJoinRetry(): void {
    if (this.joinRetryTimer !== null) {
      window.clearInterval(this.joinRetryTimer);
      this.joinRetryTimer = null;
    }
  }

  leave(): void {
    this.destroyed = true;
    this.peerConnected = false;
    this.onGuestConnected = null;
    this.stopHeartbeat();
    this.stopJoinRetry();
    this.closeNativeRtc();

    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
    if (this.peerConn) {
      try {
        this.peerConn.close();
      } catch {
        // ignore
      }
      this.peerConn = null;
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
    this.remoteClientId = '';
    this.outSeq = 0;
    this.seenIds = [];
    this.seenSet.clear();
    this.callbacks.onStatus('idle');
  }
}
