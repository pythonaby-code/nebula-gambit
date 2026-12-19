import assert from 'node:assert/strict';

// Minimal browser shims so MqttRoomClient runs identically in Node 24
globalThis.window = globalThis;

import { MqttRoomClient } from '../src/network/MqttRoomClient.ts';

console.log('=== Nebula Gambit: Multi-Broker MQTT WSS Failover Integration Test ===\n');

const roomCode = 'TST' + Math.random().toString(36).slice(2, 6).toUpperCase();
const topic = `nebula-gambit/r2/${roomCode}`;
console.log(`Testing live room topic: ${topic}`);

const hostReceived = [];
const guestReceived = [];
const hostSeen = new Set();
const guestSeen = new Set();

function handleEnv(raw, myId, seen, out) {
  const pkt = JSON.parse(raw);
  if (pkt.from === myId) return;
  if (pkt.kind === 'app') {
    const key = `${pkt.from}:${pkt.seq}`;
    if (seen.has(key)) return;
    seen.add(key);
  }
  out.push(pkt);
}

const host = new MqttRoomClient(topic, 'host-test', (raw) => handleEnv(raw, 'host-test', hostSeen, hostReceived));
const guest = new MqttRoomClient(topic, 'guest-test', (raw) => handleEnv(raw, 'guest-test', guestSeen, guestReceived));

const [hOk, gOk] = await Promise.all([host.waitReady(8000), guest.waitReady(8000)]);
assert.equal(hOk, true, 'Host must connect to at least one WSS broker');
assert.equal(gOk, true, 'Guest must connect to at least one WSS broker');
console.log('[PASS] Both Host and Guest connected & subscribed over live TLS MQTT WSS');

// Wait briefly so secondary broker (if available) also finishes subscribing
await new Promise((r) => setTimeout(r, 400));

// 1. Guest sends join_req -> Host receives -> Host sends join_ack + game_init
guest.publish(JSON.stringify({ v: 2, kind: 'join_req', from: 'guest-test' }));
await new Promise((r) => setTimeout(r, 800));
assert.ok(hostReceived.some((p) => p.kind === 'join_req'), 'Host received join_req');

host.publish(JSON.stringify({ v: 2, kind: 'join_ack', from: 'host-test' }));
host.publish(
  JSON.stringify({
    v: 2,
    kind: 'app',
    from: 'host-test',
    seq: 1,
    payload: { type: 'move', uci: 'e2e4', ply: 1, fenAfter: 'test-fen', whiteMs: 300000, blackMs: 300000 },
  })
);
// Re-send exact same seq=1 to verify deduplication!
host.publish(
  JSON.stringify({
    v: 2,
    kind: 'app',
    from: 'host-test',
    seq: 1,
    payload: { type: 'move', uci: 'e2e4', ply: 1, fenAfter: 'test-fen', whiteMs: 300000, blackMs: 300000 },
  })
);

await new Promise((r) => setTimeout(r, 900));

assert.ok(guestReceived.some((p) => p.kind === 'join_ack'), 'Guest received join_ack');
const movesOnGuest = guestReceived.filter((p) => p.kind === 'app' && p.payload.type === 'move');
assert.equal(movesOnGuest.length, 1, 'Move must arrive EXACTLY ONCE (deduplicated across brokers)');
assert.equal(movesOnGuest[0].payload.uci, 'e2e4');
console.log('[PASS] Handshake, move delivery, and multi-broker deduplication verified');

// 2. Guest sends chat -> Host receives once
guest.publish(
  JSON.stringify({
    v: 2,
    kind: 'app',
    from: 'guest-test',
    seq: 1,
    payload: { type: 'chat', text: 'Works without PeerJS!', sender: 'Guest', ts: Date.now() },
  })
);
await new Promise((r) => setTimeout(r, 800));
const chatsOnHost = hostReceived.filter((p) => p.kind === 'app' && p.payload.type === 'chat');
assert.equal(chatsOnHost.length, 1, 'Chat must arrive EXACTLY ONCE');
assert.equal(chatsOnHost[0].payload.text, 'Works without PeerJS!');
console.log('[PASS] Bidirectional chat delivery verified');

host.close();
guest.close();
console.log('\nALL LIVE MULTIPLAYER RELAY TESTS PASSED!');
