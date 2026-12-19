/**
 * Zero-dependency MQTT 3.1.1 over native browser WebSocket client supporting
 * multiple redundant public WSS brokers simultaneously (EMQX + HiveMQ).
 * Used as a resilient WebRTC signaling layer and seamless WSS relay fallback
 * whenever PeerJS cloud (0.peerjs.com) or direct UDP NAT traversal is blocked.
 */

const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let n = len;
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    out.push(b);
  } while (n > 0);
  return out;
}

function encodeUtf8(str: string): Uint8Array {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function concatBytes(parts: Array<Uint8Array | number[]>): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function buildConnectPacket(clientId: string): Uint8Array {
  const proto = encodeUtf8('MQTT');
  const flags = [0x04, 0x02, 0x00, 60]; // Protocol Level 4 (3.1.1), Clean Session, KeepAlive 60s
  const cid = encodeUtf8(clientId);
  const body = concatBytes([proto, flags, cid]);
  return concatBytes([[0x10, ...encodeRemainingLength(body.length)], body]);
}

function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const t = encodeUtf8(topic);
  const body = concatBytes([[packetId >> 8, packetId & 0xff], t, [0x00]]);
  return concatBytes([[0x82, ...encodeRemainingLength(body.length)], body]);
}

function buildPublishPacket(topic: string, payload: string): Uint8Array {
  const t = encodeUtf8(topic);
  const p = encoder.encode(payload);
  const body = concatBytes([t, p]);
  return concatBytes([[0x30, ...encodeRemainingLength(body.length)], body]);
}

const PINGREQ_PACKET = new Uint8Array([0xc0, 0x00]);

interface ParsedPacket {
  type: number;
  flags: number;
  body: Uint8Array;
}

function parsePackets(buf: Uint8Array): ParsedPacket[] {
  const packets: ParsedPacket[] = [];
  let offset = 0;

  while (offset < buf.length) {
    if (offset + 2 > buf.length) break;
    const header = buf[offset++];
    const type = header >> 4;
    const flags = header & 0x0f;

    let multiplier = 1;
    let remLen = 0;
    let byte = 0;
    let malformed = false;
    do {
      if (offset >= buf.length) {
        malformed = true;
        break;
      }
      byte = buf[offset++];
      remLen += (byte & 0x7f) * multiplier;
      multiplier *= 128;
      if (multiplier > 128 * 128 * 128 * 128) {
        malformed = true;
        break;
      }
    } while ((byte & 0x80) !== 0);

    if (malformed || offset + remLen > buf.length) break;
    const body = buf.subarray(offset, offset + remLen);
    offset += remLen;
    packets.push({ type, flags, body });
  }
  return packets;
}

function extractPublishPayload(body: Uint8Array, flags: number): { topic: string; text: string } | null {
  if (body.length < 2) return null;
  const topicLen = (body[0] << 8) | body[1];
  let idx = 2 + topicLen;
  if (idx > body.length) return null;
  const topic = decoder.decode(body.subarray(2, idx));
  const qos = (flags >> 1) & 0x03;
  if (qos > 0) idx += 2; // skip packet identifier for QoS 1/2
  if (idx > body.length) return null;
  const text = decoder.decode(body.subarray(idx));
  return { topic, text };
}

interface BrokerSlot {
  url: string;
  ws: WebSocket | null;
  subscribed: boolean;
  pingTimer: number | null;
  retryTimer: number | null;
  retryMs: number;
}

export class MqttRoomClient {
  private topic: string;
  private clientIdPrefix: string;
  private onMessage: (payload: string) => void;
  private slots: BrokerSlot[] = [];
  private closed = false;
  private readyResolve: (() => void) | null = null;
  private readyPromise: Promise<void>;
  private isAnyReady = false;
  private pendingQueue: string[] = [];

  constructor(
    topic: string,
    clientId: string,
    onMessage: (payload: string) => void,
    brokers: string[] = DEFAULT_BROKERS
  ) {
    this.topic = topic;
    this.clientIdPrefix = clientId;
    this.onMessage = onMessage;

    this.readyPromise = new Promise<void>((resolve) => {
      this.readyResolve = resolve;
    });

    for (let i = 0; i < brokers.length; i++) {
      const slot: BrokerSlot = {
        url: brokers[i],
        ws: null,
        subscribed: false,
        pingTimer: null,
        retryTimer: null,
        retryMs: 1800,
      };
      this.slots.push(slot);
      this.connectSlot(slot, i);
    }
  }

  waitReady(timeoutMs = 8000): Promise<boolean> {
    if (this.isAnyReady) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(this.isAnyReady), timeoutMs);
      void this.readyPromise.then(() => {
        window.clearTimeout(timer);
        resolve(true);
      });
    });
  }

  hasReadyBroker(): boolean {
    return this.slots.some((s) => s.subscribed && s.ws && s.ws.readyState === WebSocket.OPEN);
  }

  publish(payload: string): boolean {
    if (this.closed) return false;
    let sentCount = 0;
    const packet = buildPublishPacket(this.topic, payload);
    for (const slot of this.slots) {
      if (slot.subscribed && slot.ws && slot.ws.readyState === WebSocket.OPEN) {
        try {
          slot.ws.send(packet);
          sentCount++;
        } catch {
          // ignore individual broker send error
        }
      }
    }
    if (sentCount === 0) {
      if (this.pendingQueue.length < 32) {
        this.pendingQueue.push(payload);
      }
      return false;
    }
    return true;
  }

  private connectSlot(slot: BrokerSlot, idx: number): void {
    if (this.closed) return;
    this.clearSlotTimers(slot);
    slot.subscribed = false;

    let ws: WebSocket;
    try {
      ws = new WebSocket(slot.url, 'mqtt');
    } catch {
      this.scheduleRetry(slot, idx);
      return;
    }

    ws.binaryType = 'arraybuffer';
    slot.ws = ws;

    ws.onopen = () => {
      if (this.closed || slot.ws !== ws) {
        ws.close();
        return;
      }
      slot.retryMs = 1800;
      const cid = `${this.clientIdPrefix}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        ws.send(buildConnectPacket(cid));
      } catch {
        ws.close();
      }
    };

    ws.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (this.closed || slot.ws !== ws) return;
      if (!(event.data instanceof ArrayBuffer)) return;
      const packets = parsePackets(new Uint8Array(event.data));
      for (const pkt of packets) {
        if (pkt.type === 2) {
          // CONNACK
          if (pkt.body.length >= 2 && pkt.body[1] === 0) {
            try {
              ws.send(buildSubscribePacket(1, this.topic));
            } catch {
              ws.close();
            }
          } else {
            ws.close();
          }
        } else if (pkt.type === 9) {
          // SUBACK — broker is ready to send & receive!
          slot.subscribed = true;
          this.startKeepalive(slot);
          if (!this.isAnyReady) {
            this.isAnyReady = true;
            this.readyResolve?.();
            this.readyResolve = null;
          }
          if (this.pendingQueue.length > 0) {
            const flush = this.pendingQueue.splice(0);
            for (const msg of flush) {
              try {
                ws.send(buildPublishPacket(this.topic, msg));
              } catch {
                // ignore
              }
            }
          }
        } else if (pkt.type === 3) {
          // PUBLISH
          const parsed = extractPublishPayload(pkt.body, pkt.flags);
          if (parsed && parsed.topic === this.topic) {
            this.onMessage(parsed.text);
          }
        }
      }
    };

    ws.onerror = () => {
      // handled cleanly in onclose
    };

    ws.onclose = () => {
      this.clearSlotTimers(slot);
      slot.subscribed = false;
      if (slot.ws === ws) slot.ws = null;
      if (!this.closed) {
        this.scheduleRetry(slot, idx);
      }
    };
  }

  private startKeepalive(slot: BrokerSlot): void {
    if (slot.pingTimer !== null) window.clearInterval(slot.pingTimer);
    slot.pingTimer = window.setInterval(() => {
      if (slot.ws && slot.ws.readyState === WebSocket.OPEN) {
        try {
          slot.ws.send(PINGREQ_PACKET);
        } catch {
          slot.ws.close();
        }
      }
    }, 25_000);
  }

  private scheduleRetry(slot: BrokerSlot, idx: number): void {
    if (this.closed || slot.retryTimer !== null) return;
    const wait = slot.retryMs;
    slot.retryMs = Math.min(12_000, Math.round(slot.retryMs * 1.6));
    slot.retryTimer = window.setTimeout(() => {
      slot.retryTimer = null;
      if (!this.closed) this.connectSlot(slot, idx);
    }, wait);
  }

  private clearSlotTimers(slot: BrokerSlot): void {
    if (slot.pingTimer !== null) {
      window.clearInterval(slot.pingTimer);
      slot.pingTimer = null;
    }
    if (slot.retryTimer !== null) {
      window.clearTimeout(slot.retryTimer);
      slot.retryTimer = null;
    }
  }

  close(): void {
    this.closed = true;
    for (const slot of this.slots) {
      this.clearSlotTimers(slot);
      slot.subscribed = false;
      if (slot.ws) {
        try {
          slot.ws.close();
        } catch {
          // ignore
        }
        slot.ws = null;
      }
    }
    this.slots = [];
    this.pendingQueue = [];
  }
}
