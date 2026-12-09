import { DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { Readable } from 'node:stream';

export function createPrivateObjectStorage(client, bucket) {
  function object(key) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) throw new Error('Invalid storage key.');
    return { Bucket: bucket, Key: 'lesson-resources/' + key };
  }
  return {
    async check() {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    },
    async put(key, source) {
      await new Upload({
        client, queueSize: 1, leavePartsOnError: false,
        params: { ...object(key), Body: source, ContentType: 'application/octet-stream', IfNoneMatch: '*' },
      }).done();
    },
    async open(key, range) {
      const response = await client.send(new GetObjectCommand({
        ...object(key), Range: range ? `bytes=${range.start}-${range.end}` : undefined,
      }));
      if (!(response.Body instanceof Readable)) throw new Error('Object storage returned no Node stream.');
      return response.Body;
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand(object(key)));
    },
  };
}
