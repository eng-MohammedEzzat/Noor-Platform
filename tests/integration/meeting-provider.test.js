import { expect, test } from 'vitest';
import { createMeetingProvider } from '../../backend/src/modules/meetings/provider.js';

const env = { LIVEKIT_URL: 'wss://test.livekit.cloud', LIVEKIT_API_KEY: 'test-key', LIVEKIT_API_SECRET: 'test-secret-with-sufficient-length-123456' };
test('official SDK JWT expires in five minutes with only media grants and no administration', async () => {
  const provider = createMeetingProvider(env);
  for (const role of ['student', 'host']) {
    const token = await provider.issueToken({ room: 'class-test', identity: 'student-id', role, ttlSeconds: 300 });
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url'));
    expect(claims.exp - claims.nbf).toBe(300);
    expect(claims.video).toEqual({ room: 'class-test', roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false });
    expect(claims.sub).toBe('student-id');
    expect(token).not.toContain(env.LIVEKIT_API_SECRET);
  }
});
test('strict Cloud removal cutoff rejects even a same-second token and mute never unmutes', async () => {
  let removal, muted = [];
  const client = {
    async removeParticipant(...args) { removal = args; },
    async getParticipant() { return { tracks: [{ type: 0, sid: 'microphone' }, { type: 1, sid: 'camera' }] }; },
    async mutePublishedTrack(...args) { muted.push(args); },
  };
  const provider = createMeetingProvider(env, client);
  const before = BigInt(Math.floor(Date.now() / 1000));
  await provider.removeParticipant('class-test', 'student-id');
  expect(removal.slice(0, 2)).toEqual(['class-test', 'student-id']);
  expect(removal[2].revokeTokenTs).toBeGreaterThan(before);
  await provider.muteParticipant('class-test', 'student-id');
  expect(muted).toEqual([['class-test', 'student-id', 'microphone', true]]);
});
test('unconfigured media stays unavailable and self-hosted provider URLs are rejected', () => {
  expect(createMeetingProvider({})).toBeUndefined();
  expect(() => createMeetingProvider({ ...env, LIVEKIT_URL: 'wss://localhost' })).toThrow('LiveKit Cloud');
});
