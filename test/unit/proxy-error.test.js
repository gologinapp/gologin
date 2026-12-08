import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';

import { GoLogin } from '../../src/gologin.js';
import { describeProxyError, proxyCheckError } from '../../src/utils/proxy-error.js';

const httpError = (statusCode, message = '') => Object.assign(new Error(message), { statusCode });

test('an HTTP error with no body is described by its status', () => {
  assert.equal(describeProxyError(httpError(407)), 'HTTP 407 Proxy Authentication Required');
  assert.equal(describeProxyError(httpError(502)), 'HTTP 502 Bad Gateway');
  assert.equal(describeProxyError(httpError(599)), 'HTTP 599');
});

test('an HTTP error body is kept after the status, whitespace collapsed and cut to 200 characters', () => {
  assert.equal(
    describeProxyError(httpError(403, '<html>\n  <body>Access denied</body>\n</html>')),
    'HTTP 403 Forbidden: <html> <body>Access denied</body> </html>',
  );

  const long = describeProxyError(httpError(500, 'x'.repeat(500)));
  assert.equal(long, `HTTP 500 Internal Server Error: ${'x'.repeat(200)}…`);
});

test('an HTTP error already described is not described twice', () => {
  assert.equal(describeProxyError(httpError(502, 'HTTP 502 Bad Gateway (Gologin)')), 'HTTP 502 Bad Gateway (Gologin)');
});

test('a network error with no message is described by its inner errors', () => {
  const error = new AggregateError(
    [
      Object.assign(new Error('connect ECONNREFUSED ::1:8080'), { code: 'ECONNREFUSED' }),
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8080'), { code: 'ECONNREFUSED' }),
    ],
    '',
  );
  error.code = 'ECONNREFUSED';

  assert.equal(describeProxyError(error), 'connect ECONNREFUSED ::1:8080; connect ECONNREFUSED 127.0.0.1:8080');
});

test('an error code missing from the message is added', () => {
  assert.equal(describeProxyError(Object.assign(new Error(''), { code: 'ECONNRESET' })), 'ECONNRESET');
  assert.equal(describeProxyError(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })), 'socket hang up (ECONNRESET)');
  assert.equal(describeProxyError(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })), 'read ECONNRESET');
});

test('a proxy check response object (not an Error) is described by its status', () => {
  assert.equal(describeProxyError({ statusCode: 403, body: {} }), 'HTTP 403 Forbidden');
});

test('an error with nothing to describe still says so', () => {
  assert.equal(describeProxyError(new Error('')), 'Error with no message');
  assert.equal(describeProxyError(new TypeError('   ')), 'TypeError with no message');
  assert.equal(describeProxyError(undefined), 'unknown error');
  assert.equal(describeProxyError('timeout'), 'timeout');
});

test('proxyCheckError adds the "Proxy Error." prefix once and keeps the cause', () => {
  const cause = httpError(407);
  const error = proxyCheckError(cause);

  assert.equal(error.message, 'Proxy Error. HTTP 407 Proxy Authentication Required');
  assert.equal(error.cause, cause);
  assert.equal(error.statusCode, 407);

  const socks = proxyCheckError(new Error('Proxy Error. Socks5 Authentication failed'));
  assert.equal(socks.message, 'Proxy Error. Socks5 Authentication failed');

  const code = proxyCheckError(Object.assign(new Error(''), { code: 'ECONNRESET' }));
  assert.equal(code.message, 'Proxy Error. ECONNRESET');
  assert.equal(code.code, 'ECONNRESET');
});

const withFakeProxy = async (reply, run) => {
  const server = net.createServer((socket) => socket.once('data', () => socket.end(reply)));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(server.address().port);
  } finally {
    server.close();
  }
};

test('getTimeZone through an HTTP proxy that refuses the login names the status', async () => {
  await withFakeProxy('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n', async (port) => {
    const gl = new GoLogin({ proxyCheckTimeout: 3000, proxyCheckAttempts: 1 });
    const proxy = { mode: 'http', host: '127.0.0.1', port, username: 'u', password: 'p' };

    await assert.rejects(gl.getTimeZone(proxy), (error) => {
      assert.equal(error.message, 'HTTP 407 Proxy Authentication Required');
      assert.equal(error.statusCode, 407);
      assert.equal(proxyCheckError(error).message, 'Proxy Error. HTTP 407 Proxy Authentication Required');

      return true;
    });
  });
});