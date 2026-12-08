import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { GoLogin } from '../../src/gologin.js';
import { PROFILE_DOWNLOAD_FAILED_CODE, profileDownloadError } from '../../src/utils/profile-download-error.js';

const undiciFetchFailed = (code, message) =>
  new TypeError('fetch failed', { cause: Object.assign(new Error(message), { code }) });

test('message names the network cause and keeps the original error', () => {
  const cause = undiciFetchFailed('UND_ERR_CONNECT_TIMEOUT', 'Connect Timeout Error');
  const error = profileDownloadError(cause);

  assert.equal(error.message, 'Profile download failed: fetch failed (UND_ERR_CONNECT_TIMEOUT)');
  assert.equal(error.code, PROFILE_DOWNLOAD_FAILED_CODE);
  assert.equal(error.cause, cause);
});

test('falls back to the inner message when the cause has no code', () => {
  const error = profileDownloadError(new TypeError('terminated', { cause: new Error('other side closed') }));

  assert.equal(error.message, 'Profile download failed: terminated (other side closed)');
});

test('plain error without a cause', () => {
  assert.equal(profileDownloadError(new Error('boom')).message, 'Profile download failed: boom');
});

test('start fails with the download error and writes no profile zip', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gologin-dl-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const gl = new GoLogin({ token: 'test', profile_id: 'p1', tmpdir: dir });
  const cause = undiciFetchFailed('ECONNRESET', 'read ECONNRESET');
  gl.getProfileS3 = async () => {
    throw cause;
  };

  await assert.rejects(gl.downloadProfileAndExtract({}, false), (error) => {
    assert.equal(error.code, PROFILE_DOWNLOAD_FAILED_CODE);
    assert.equal(error.message, 'Profile download failed: fetch failed (ECONNRESET)');
    assert.equal(error.cause, cause);

    return true;
  });

  // An empty profile here would be uploaded on stop and overwrite the stored one.
  assert.deepEqual(await readdir(dir), []);
});
