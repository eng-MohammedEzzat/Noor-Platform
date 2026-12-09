import { S3Client } from '@aws-sdk/client-s3';
import { fileURLToPath } from 'node:url';
import { createLocalStorage } from '../../storage/local.js';
import { createPrivateObjectStorage } from '../../storage/private-s3.js';

export function resourceStorage() {
  const bucket = process.env.RESOURCE_S3_BUCKET;
  if (bucket) return createPrivateObjectStorage(new S3Client({
    region: process.env.AWS_REGION,
    endpoint: process.env.RESOURCE_S3_ENDPOINT,
    forcePathStyle: Boolean(process.env.RESOURCE_S3_ENDPOINT),
    requestHandler: { connectionTimeout: 5_000, requestTimeout: 60_000, throwOnRequestTimeout: true },
  }), bucket);
  return createLocalStorage(process.env.RESOURCE_LOCAL_DIRECTORY ||
    fileURLToPath(new URL('../../../../.local/resources/', import.meta.url)));
}

function byteLimit(variable, max) {
  const value = process.env[variable];
  if (!value) return;
  const bytes = Number(value);
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > max) {
    throw new Error(variable + ' must be a positive integer at most ' + max + '.');
  }
  return bytes;
}

export function resourceLimits() {
  return {
    maxDocumentBytes: byteLimit('RESOURCE_MAX_DOCUMENT_BYTES', 100 * 1024 ** 2),
    maxVideoBytes: byteLimit('RESOURCE_MAX_VIDEO_BYTES', 500 * 1024 ** 2),
  };
}
