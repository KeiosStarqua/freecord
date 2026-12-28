// Test-only, IPv4 loopback STUN binding responder. Chromium in containers with
// no network adapter can discover its local candidate without an Internet service.
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
export async function loopback() {
  const socket = createSocket('udp4');
  socket.on('message', (msg, peer) => {
    if (
      peer.address !== '127.0.0.1' ||
      msg.length < 20 ||
      msg.readUInt16BE(0) !== 1 ||
      msg.readUInt32BE(4) !== 0x2112a442
    )
      return;
    const response = Buffer.alloc(32);
    response.writeUInt16BE(0x101);
    response.writeUInt16BE(12, 2);
    msg.copy(response, 4, 4, 20);
    response.writeUInt16BE(0x20, 20);
    response.writeUInt16BE(8, 22);
    response.writeUInt16BE(1, 24);
    response.writeUInt16BE(peer.port ^ 0x2112, 26);
    response.writeUInt32BE(0x7f000001 ^ 0x2112a442, 28);
    socket.send(response, peer.port, peer.address);
  });
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  socket.unref();
  return { ice: [{ urls: 'stun:127.0.0.1:' + socket.address().port }], close: () => socket.close() };
}
