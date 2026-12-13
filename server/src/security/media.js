/**
 * Upload checks for /extract: the real file type comes from the file's first bytes (magic numbers), not
 * from its name or the declared MIME type. Image metadata (EXIF, GPS, XMP, text chunks) is removed in
 * memory before the image is sent to the AI provider. Nothing is written to disk.
 */

/** Detect the real kind of a file from its bytes: 'png' | 'jpeg' | 'webp' | 'mp3' | 'wav' | 'mp4' | 'aac' | null */
export function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  const ascii = (a, b) => buf.toString('latin1', a, b);
  if (buf[0] === 0x89 && ascii(1, 4) === 'PNG' && buf[4] === 0x0d && buf[5] === 0x0a) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'wav';
  if (ascii(4, 8) === 'ftyp') return 'mp4'; // MP4, M4A and MOV share the ISO base media container
  if (ascii(0, 3) === 'ID3') return 'mp3';
  if (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) return 'aac'; // ADTS
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'mp3'; // MPEG audio frame sync
  return null;
}

/** Which sniffed kinds each declared MIME type may be. */
export const ALLOWED_KINDS = {
  'image/png': ['png'],
  'image/jpeg': ['jpeg'],
  'image/webp': ['webp'],
  'audio/mpeg': ['mp3'],
  'audio/mp3': ['mp3'],
  'audio/wav': ['wav'],
  'audio/x-wav': ['wav'],
  'audio/wave': ['wav'],
  'audio/mp4': ['mp4'],
  'audio/x-m4a': ['mp4'],
  'audio/m4a': ['mp4'],
  'audio/aac': ['aac', 'mp4'],
  'video/mp4': ['mp4'],
  'video/quicktime': ['mp4'],
};

/** JPEG: drop APP1 (EXIF/XMP), APP2-APP15 except ICC colour profiles, and comments. */
function stripJpeg(buf) {
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // not a clean marker stream: leave as is (it is still sent as given)
    const marker = buf[i + 1];
    if (marker === 0xda) { out.push(buf.subarray(i)); return Buffer.concat(out); } // start of scan: rest is image data
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(buf.subarray(i, i + 2)); i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.subarray(i, i + 2 + len);
    const isIcc = marker === 0xe2 && buf.toString('latin1', i + 4, i + 15) === 'ICC_PROFILE';
    const drop = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && !isIcc);
    if (!drop) out.push(seg);
    i += 2 + len;
  }
  return Buffer.concat(out);
}

/** PNG: drop eXIf and text chunks (tEXt, zTXt, iTXt) and time stamps. */
function stripPng(buf) {
  const out = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) return buf;
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

/** WebP: drop EXIF and XMP chunks, clear their flags in VP8X, fix the RIFF size. */
function stripWebp(buf) {
  const out = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString('latin1', i, i + 4);
    const len = buf.readUInt32LE(i + 4);
    const end = i + 8 + len + (len % 2);
    if (end > buf.length + 1) return buf;
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = Buffer.from(buf.subarray(i, Math.min(end, buf.length)));
      if (type === 'VP8X') chunk[8] &= ~(0x08 | 0x04); // EXIF and XMP present flags
      out.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(out);
  const head = Buffer.from(buf.subarray(0, 12));
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

/** Remove image metadata in memory. Other kinds are returned unchanged. */
export function stripImageMetadata(buf, kind) {
  try {
    if (kind === 'jpeg') return stripJpeg(buf);
    if (kind === 'png') return stripPng(buf);
    if (kind === 'webp') return stripWebp(buf);
  } catch {
    /* malformed: fall through and send as received */
  }
  return buf;
}

/** Display-safe file name: no paths, control or bidi characters, at most 120 characters. */
export function safeFileName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop();
  const clean = base.replace(/[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩<>"'`]/g, '').trim().slice(0, 120);
  return clean || 'file';
}
