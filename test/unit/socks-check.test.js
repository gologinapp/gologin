import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';

import { SocksProxyAgent } from 'socks-proxy-agent';

import { GEO_CHECK_URL } from '../../src/utils/geo-check.js';
import { checkSocksProxy } from '../../src/utils/http.js';

test('checkSocksProxy rejects when the SOCKS proxy never answers', async () => {
  const sockets = [];
  const server = net.createServer((socket) => sockets.push(socket));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const agent = new SocksProxyAgent(`socks://127.0.0.1:${server.address().port}`);
    const startedAt = Date.now();

    await assert.rejects(checkSocksProxy({ agent, url: GEO_CHECK_URL, timeout: 200 }), /Request timeout after 200ms/);
    assert.ok(Date.now() - startedAt < 2000);
  } finally {
    sockets.forEach((socket) => socket.destroy());
    server.close();
  }
});
