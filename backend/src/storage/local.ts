import { createReadStream, createWriteStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { link, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function createLocalStorage(directory: string) {
  const root = resolve(directory);

  function pathFor(key: string) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) {
      throw new Error('Invalid storage key.');
    }
    return resolve(root, key);
  }

  return {
    async put(key: string, source: Readable) {
      const path = pathFor(key);
      await mkdir(root, { recursive: true });
      const temporary = resolve(root, randomUUID() + '.partial');
      try {
        await pipeline(source, createWriteStream(temporary, { flags: 'wx' }));
        await link(temporary, path);
      } finally {
        await rm(temporary, { force: true });
      }
    },
    open(key: string) {
      return createReadStream(pathFor(key));
    },
  };
}
