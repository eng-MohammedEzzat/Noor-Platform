import { createReadStream, createWriteStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { access, link, mkdir, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

export function createLocalStorage(directory) {
  const root = resolve(directory);

  function pathFor(key) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key)) {
      throw new Error('Invalid storage key.');
    }
    return resolve(root, key);
  }

  return {
    async check() {
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK);
    },
    async put(key, source) {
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
    open(key, range) {
      return createReadStream(pathFor(key), range);
    },
    async delete(key) {
      await rm(pathFor(key), { force: true });
    },
  };
}
