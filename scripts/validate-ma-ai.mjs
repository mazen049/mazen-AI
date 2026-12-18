import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const inlineScripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter(([, attributes, body]) => !/\\bsrc\\s*=/.test(attributes) && body.trim());

assert.ok(inlineScripts.length > 0, 'Expected at least one inline application script.');
for (const [index, [, , body]] of inlineScripts.entries()) {
  new vm.Script(body, { filename: `index.html:inline-script-${index + 1}` });
}

const requiredGuards = [
  ['per-account local history', /function userStorageKey\\(userId,kind\\)/],
  ['stored-history validation', /function sanitizeStoredChats\\(/],
  ['history payload normalization', /const safeHistory=/],
  ['account-switch cancellation', /activeSendRequestId\\+\\+;activeImageRequestId\\+\\+/],
  ['stale chat response rejection', /ownerId!==currentStorageUserId\\|\\|requestId!==activeSendRequestId/],
  ['stale image response rejection', /ownerId!==currentStorageUserId\\|\\|requestId!==activeImageRequestId/],
  ['image attachment count limit', /maxCount=4,maxBytes=12\\*1024\\*1024/],
];

for (const [label, pattern] of requiredGuards) {
  assert.match(html, pattern, `Missing security regression guard: ${label}`);
}

assert.doesNotMatch(
  html,
  /localStorage\\.getItem\\(K\\.chats\\)/,
  'Legacy globally shared conversation history must not be loaded into an account session.',
);
assert.doesNotMatch(
  html,
  /localStorage\\.setItem\\(K\\.(?:chats|active)/,
  'Conversation history must not be written to the legacy shared storage keys.',
);

console.log(`MA AI validation passed: ${inlineScripts.length} inline script(s) parse and ${requiredGuards.length + 2} privacy/security regression checks passed.`);
