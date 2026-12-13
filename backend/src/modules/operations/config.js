export function validateRuntime(env = process.env, role = 'api') {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  if (env.PLATFORM_SCHOOL_ID && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(env.PLATFORM_SCHOOL_ID)) {
    throw new Error('PLATFORM_SCHOOL_ID must be a UUID.');
  }
  const port = Number(env.API_PORT ?? 3001);
  if (role === 'api' && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new Error('API_PORT must be a valid port.');
  const capacity = Number(env.MEETING_CAPACITY ?? 30);
  if (role === 'api' && (!Number.isInteger(capacity) || capacity < 2 || capacity > 500)) throw new Error('MEETING_CAPACITY must be between 2 and 500.');
  if (env.NODE_ENV !== 'production') return;
  if (role === 'api' && !env.PLATFORM_SCHOOL_ID) throw new Error('PLATFORM_SCHOOL_ID is required in production.');
  const required = ['RESOURCE_S3_BUCKET', 'AWS_REGION'];
  if (role === 'api') required.push('WEB_ORIGIN', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET');
  for (const name of required) if (!env[name]) throw new Error(name + ' is required in production.');
  if (env.RESOURCE_S3_ENDPOINT) {
    let endpoint;
    try { endpoint = new URL(env.RESOURCE_S3_ENDPOINT); } catch { throw new Error('RESOURCE_S3_ENDPOINT must use HTTPS in production.'); }
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('RESOURCE_S3_ENDPOINT must use HTTPS in production.');
  }
  if (role === 'api') {
    let origin;
    try { origin = new URL(env.WEB_ORIGIN); } catch { throw new Error('WEB_ORIGIN must be a valid HTTPS origin.'); }
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('WEB_ORIGIN must be a valid HTTPS origin.');
    const smtpPort = Number(env.SMTP_PORT);
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) throw new Error('SMTP_PORT must be a valid port.');
  }
}
