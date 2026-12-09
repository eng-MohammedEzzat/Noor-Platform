import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { resourceFormats } from '@learning/contracts/resources';
import { AccountError } from '../auth/service.js';

const badType = () => new AccountError(415, 'resourceTypeUnsupported');
export const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function uploadDetails(mime, encodedFilename) {
  if (!mime || !Object.hasOwn(resourceFormats, mime)) throw badType();
  let name;
  try { name = decodeURIComponent(encodedFilename ?? '').trim(); }
  catch { throw new AccountError(400, 'invalidInput'); }
  if (!name || name.length > 180 || /[\u0000-\u001f\u007f/\\]/.test(name)) throw new AccountError(400, 'invalidInput');
  const format = mime;
  if (!resourceFormats[format].some((extension) => name.toLowerCase().endsWith(extension))) throw badType();
  return { name, mime: format };
}

function matchesHeader(mime, header) {
  switch (mime) {
    case 'application/pdf': return /^%PDF-\d\.\d/.test(header.toString('latin1'));
    case 'image/png': return header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case 'image/jpeg': return header.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
    case wordMime: return header.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]));
    case 'video/mp4': return header.length >= 12 && header.toString('latin1', 4, 8) === 'ftyp'
      && /^(isom|iso[2-9]|mp4[12]|avc1|dash|MSNV|M4V |3gp[4-9])$/.test(header.toString('latin1', 8, 12));
    case 'video/webm': return header.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
  }
}

export async function storeUpload(
  storage, key, source, options,
) {
  if (options.length !== undefined && options.length > options.limit) throw new AccountError(413, 'resourceTooLarge');
  let size = 0;

  async function* validated() {
    let prefix = Buffer.alloc(0);
    let checked = false;
    for await (const chunk of source.iterator({ destroyOnReturn: false })) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > options.limit) throw new AccountError(413, 'resourceTooLarge');
      if (checked) {
        yield bytes;
        continue;
      }
      const take = Math.min(16 - prefix.length, bytes.length);
      prefix = Buffer.concat([prefix, bytes.subarray(0, take)]);
      if (prefix.length < 16) continue;
      if (!matchesHeader(options.mime, prefix)) throw badType();
      checked = true;
      yield prefix;
      yield bytes.subarray(take);
    }
    if (!checked) {
      if (!matchesHeader(options.mime, prefix)) throw badType();
      yield prefix;
    }
  }

  await storage.put(key, Readable.from(validated()));
  if (options.mime === wordMime) await validateWordArchive(storage, key, size);
  return size;
}

async function readRange(storage, key, start, end) {
  const chunks = [];
  for await (const chunk of await storage.open(key, { start, end })) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function validateWordArchive(storage, key, size) {
  const tail = await readRange(storage, key, Math.max(0, size - 65_557), size - 1);
  const signature = Buffer.from([80, 75, 5, 6]);
  const end = tail.lastIndexOf(signature);
  if (end < 0 || end + 22 > tail.length || tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6)) throw badType();
  const length = tail.readUInt32LE(end + 12);
  const offset = tail.readUInt32LE(end + 16);
  if (!length || length > 512 * 1024 || offset + length > size - tail.length + end) throw badType();
  const directory = await readRange(storage, key, offset, offset + length - 1);
  const entries = new Set();
  for (let index = 0; index < directory.length;) {
    if (index + 46 > directory.length || directory.readUInt32LE(index) !== 0x02014b50) throw badType();
    const nameLength = directory.readUInt16LE(index + 28);
    const endOfName = index + 46 + nameLength;
    const next = endOfName + directory.readUInt16LE(index + 30) + directory.readUInt16LE(index + 32);
    if (!nameLength || next > directory.length) throw badType();
    entries.add(directory.toString('utf8', index + 46, endOfName));
    index = next;
  }
  if (!entries.has('[Content_Types].xml') || !entries.has('word/document.xml') || entries.has('word/vbaProject.bin')) throw badType();
}
