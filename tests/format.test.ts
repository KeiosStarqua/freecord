import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFileSize } from '../apps/web/src/format.ts';

test('Attachment size labels use compact binary units', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(1023), '1023 B');
  assert.equal(formatFileSize(1024), '1 KiB');
  assert.equal(formatFileSize(1536 * 1024), '1.5 MiB');
  assert.equal(formatFileSize(70000), '68 KiB');
  assert.equal(formatFileSize(100 * 1024 * 1024), '100 MiB');
  assert.equal(formatFileSize(undefined), '');
  assert.equal(formatFileSize(-1), '');
});
