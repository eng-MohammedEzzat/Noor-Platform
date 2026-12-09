import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { S3Client } from '@aws-sdk/client-s3';
import { expect, test } from 'vitest';
import { createPrivateObjectStorage } from '../../backend/src/storage/private-s3.js';

test('private object storage streams signed writes and forwards byte ranges', async () => {
  const requests = [];
  let object;
  const service = createServer(async (request, response) => {
    requests.push({
      method: request.method, url: request.url, range: request.headers.range,
      signed: Boolean(request.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')),
      conditional: request.headers['if-none-match'], acl: request.headers['x-amz-acl'],
    });
    switch (request.method) {
      case 'PUT':
        if (object !== undefined) { response.writeHead(412).end(); break; }
        object = await text(request);
        response.writeHead(200, { ETag: '"stored"' }).end();
        break;
      case 'GET':
        if (object === undefined) { response.writeHead(404).end(); break; }
        response.writeHead(206, { 'Content-Range': 'bytes 1-3/5' }).end(object.slice(1, 4));
        break;
      case 'DELETE':
        object = undefined;
        response.writeHead(204).end();
        break;
    }
  }).listen(0, '127.0.0.1');
  await once(service, 'listening');
  const address = service.address();
  if (!address || typeof address === 'string') throw new Error('Missing S3 fixture address');
  const client = new S3Client({
    endpoint: 'http://127.0.0.1:' + address.port, region: 'us-east-1', forcePathStyle: true,
    credentials: { accessKeyId: 'fixture-test', secretAccessKey: 'fixture-test-secret' },
  });
  try {
    const storage = createPrivateObjectStorage(client, 'private-fixture');
    const key = randomUUID();
    await storage.put(key, Readable.from([Buffer.from('hello')]));
    await expect(storage.put(key, Readable.from([Buffer.from('other')]))).rejects.toMatchObject({ $metadata: { httpStatusCode: 412 } });
    expect(await text(await storage.open(key, { start: 1, end: 3 }))).toBe('ell');
    await storage.delete(key);
    expect(object).toBeUndefined();
    expect(requests.map(({ method, range, conditional }) => ({ method, range, conditional }))).toEqual([
      { method: 'PUT', conditional: '*' }, { method: 'PUT', conditional: '*' },
      { method: 'GET', range: 'bytes=1-3' }, { method: 'DELETE' },
    ]);
    expect(requests.every(({ signed, url, acl }) => signed && !acl &&
      url?.startsWith('/private-fixture/lesson-resources/' + key))).toBe(true);
  } finally {
    client.destroy();
    await new Promise((resolve) => service.close(() => resolve()));
  }
});
