import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';

import { GoLogin } from '../../src/gologin.js';
import { getIntlProfileConfig } from '../../src/utils/browser.js';
import { GEO_CHECK_FALLBACK_URL, GEO_CHECK_URL, requestGeoWithFallback } from '../../src/utils/geo-check.js';

const PRIMARY_GEO = {
  ip: '1.2.3.4',
  country: 'DE',
  stateProv: 'Hesse',
  city: 'Frankfurt am Main',
  timezone: 'Europe/Berlin',
  ll: ['50.11552', '8.68417'],
  languages: 'de',
  accuracy: 100,
};

const FALLBACK_GEO = {
  ip: '5.6.7.8',
  location: {
    country: 'Russia',
    country_code: 'RU',
    region: 'St. Petersburg',
    city: 'St Petersburg',
    latitude: 59.88,
    longitude: 30.43,
    accuracy_radius_km: null,
    timezone: 'Europe/Moscow',
  },
};

const createRequest = (replies) => {
  const urls = [];
  const request = async (url) => {
    urls.push(url);
    const reply = replies[url];
    if (reply instanceof Error) {
      throw reply;
    }

    return typeof reply === 'string' ? reply : JSON.stringify(reply);
  };

  return { request, urls };
};

test('the fallback checker is not called when the primary one answers', async () => {
  const { request, urls } = createRequest({ [GEO_CHECK_URL]: PRIMARY_GEO });

  assert.deepEqual(await requestGeoWithFallback(request), PRIMARY_GEO);
  assert.deepEqual(urls, [GEO_CHECK_URL]);
});

test('a primary checker error falls back to floppydata, converted to the primary format', async () => {
  const { request, urls } = createRequest({
    [GEO_CHECK_URL]: new Error('socket hang up'),
    [GEO_CHECK_FALLBACK_URL]: FALLBACK_GEO,
  });

  const geo = await requestGeoWithFallback(request);

  assert.deepEqual(urls, [GEO_CHECK_URL, GEO_CHECK_FALLBACK_URL]);
  assert.deepEqual(geo, {
    ip: '5.6.7.8',
    country: 'RU',
    stateProv: 'St. Petersburg',
    city: 'St Petersburg',
    timezone: 'Europe/Moscow',
    ll: ['59.88', '30.43'],
    languages: 'ru',
    accuracy: 100,
  });
  assert.equal(getIntlProfileConfig({}, geo, true).accept_languages, 'ru-RU,ru,en-US,en');
});

test('an unusable primary answer also falls back', async () => {
  for (const reply of ['<html>blocked</html>', '', 'null', '{}']) {
    const { request } = createRequest({ [GEO_CHECK_URL]: reply, [GEO_CHECK_FALLBACK_URL]: FALLBACK_GEO });

    assert.equal((await requestGeoWithFallback(request)).ip, '5.6.7.8');
  }
});

test('a fallback answer without coordinates, country or accuracy is still usable', async () => {
  const { request } = createRequest({
    [GEO_CHECK_URL]: new Error('timeout'),
    [GEO_CHECK_FALLBACK_URL]: {
      ip: '5.6.7.8',
      location: { country_code: null, region: null, city: null, latitude: null, longitude: null, timezone: 'Europe/Berlin' },
    },
  });

  assert.deepEqual(await requestGeoWithFallback(request), {
    ip: '5.6.7.8',
    country: '',
    stateProv: '',
    city: '',
    timezone: 'Europe/Berlin',
    ll: [],
    languages: '',
    accuracy: 100,
  });
});

test('when both checkers fail the primary error is thrown', async () => {
  const primaryError = new Error('primary');
  for (const reply of [new Error('fallback'), 'not json', { ip: '5.6.7.8', location: null }]) {
    const { request } = createRequest({ [GEO_CHECK_URL]: primaryError, [GEO_CHECK_FALLBACK_URL]: reply });

    await assert.rejects(requestGeoWithFallback(request), (error) => error === primaryError);
  }
});

const withServer = async (onConnection, run) => {
  const server = net.createServer(onConnection);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(server.address().port);
  } finally {
    server.close();
  }
};

const EXPECTED_HOSTS = [GEO_CHECK_URL, GEO_CHECK_FALLBACK_URL].map((url) => new URL(url).hostname);

const getHostsAskedThroughHttpProxy = async (options) => {
  const hosts = [];
  const onConnection = (socket) => {
    socket.on('error', () => {});
    socket.once('data', (data) => {
      hosts.push(data.toString().match(/^CONNECT ([^:]+):443/)[1]);
      socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
    });
  };

  await withServer(onConnection, async (port) => {
    const gl = new GoLogin({ proxyCheckTimeout: 3000, ...options });

    await assert.rejects(gl.getTimeZone({ mode: 'http', host: '127.0.0.1', port, username: 'u', password: 'p' }), /HTTP 502 Bad Gateway/);
  });

  return hosts;
};

test('getTimeZone asks each checker once through an HTTP proxy by default', async () => {
  assert.deepEqual(await getHostsAskedThroughHttpProxy({}), EXPECTED_HOSTS);
});

test('getTimeZone tries each checker proxyCheckAttempts times when it is set', async () => {
  const [primaryHost, fallbackHost] = EXPECTED_HOSTS;

  assert.deepEqual(
    await getHostsAskedThroughHttpProxy({ proxyCheckAttempts: 2 }),
    [primaryHost, primaryHost, fallbackHost, fallbackHost],
  );
});

test('getTimeZone asks both checkers through a SOCKS proxy', async () => {
  const hosts = [];
  const onConnection = (socket) => {
    socket.on('error', () => {});
    socket.once('data', () => {
      socket.write(Buffer.from([5, 0]));
      socket.once('data', (data) => {
        hosts.push(data.subarray(5, 5 + data[4]).toString());
        socket.end(Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0]));
      });
    });
  };

  await withServer(onConnection, async (port) => {
    const gl = new GoLogin({});

    await assert.rejects(gl.getTimeZone({ mode: 'socks5', host: '127.0.0.1', port }), /^Error: Proxy Error\. /);
  });

  assert.deepEqual(hosts, EXPECTED_HOSTS);
});
