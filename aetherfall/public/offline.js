import { createSimulation } from './simulation.js';

// Direct local transport for the self-contained edition. Browsers can
// disable localStorage on file: URLs, so retain in-memory saves as a backup.
const memory = new Map();
function readSave(key) {
  if (memory.has(key)) return JSON.parse(memory.get(key));
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function writeSave(key, data) {
  const value = JSON.stringify(data);
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* Private browsing */ }
}
function randomUUID() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2,14);
}
export function offline(onMessage) {
  let closed = false;
  function send(socket, message) {
    // Match real network snapshots, especially mutable inventory and boss casts.
    const copy = JSON.parse(JSON.stringify(message));
    queueMicrotask(() => {
      if (!closed) onMessage(copy);
    });
  }
  const world = createSimulation({
    readSave, writeSave, send, randomUUID,
    saveFile:(secret, cls) => 'aetherfall.offline.v1.' + cls
  });
  const socket = { bufferedAmount:0, close };
  const tick = setInterval(world.update, world.tickSeconds * 1000);
  const save = setInterval(world.saveAll, 1500);
  globalThis.addEventListener?.('pagehide', world.saveAll);
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(tick);
    clearInterval(save);
    globalThis.removeEventListener?.('pagehide', world.saveAll);
    world.disconnect(socket.player);
  }
  send(socket,{ type:'hello', online:0 });
  return {
    send(message) {
      if (closed || !message) return;
      if (socket.player) world.order(socket.player, message);
      else if (message.type === 'join') world.join(socket, { ...message, token:'offline-avatar' });
    },
    close
  };
}
