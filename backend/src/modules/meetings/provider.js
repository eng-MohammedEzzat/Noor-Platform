import { AccessToken, RoomServiceClient, TrackType } from 'livekit-server-sdk';
import { AccountError } from '../auth/service.js';

// Cloud token revocation is part of this adapter's security contract.
export function createMeetingProvider(env = process.env, client) {
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) return undefined;
  const endpoint = new URL(env.LIVEKIT_URL);
  if (endpoint.protocol !== 'wss:' || !endpoint.hostname.endsWith('.livekit.cloud') || endpoint.username || endpoint.password || endpoint.port || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('Meetings require a LiveKit Cloud wss URL for strict token revocation.');
  }
  const rooms = client ?? new RoomServiceClient('https://' + endpoint.host, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  return {
    url: endpoint.origin,
    createRoom: (room, capacity) => rooms.createRoom({ name: room, maxParticipants: capacity, emptyTimeout: 300 }),
    async issueToken({ room, identity, ttlSeconds }) {
      if (ttlSeconds !== 300) throw new AccountError(400, 'invalidInput');
      const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, { identity, ttl: ttlSeconds });
      token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false });
      return token.toJwt();
    },
    removeParticipant: (room, identity) => rooms.removeParticipant(room, identity, { revokeTokenTs: BigInt(Math.floor(Date.now() / 1000) + 1) }),
    async muteParticipant(room, identity) {
      const participant = await rooms.getParticipant(room, identity);
      for (const track of participant.tracks) if (track.type === TrackType.AUDIO) await rooms.mutePublishedTrack(room, identity, track.sid, true);
    },
  };
}
