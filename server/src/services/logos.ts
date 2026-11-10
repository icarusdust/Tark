import { createHash } from 'node:crypto';
import { LOGO_MAX_BYTES } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { HttpError } from '../http.ts';

// sniff the bytes, don't trust the mime type. no svg (scripts)
function sniff(buf: Buffer): string | null {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function saveLogo(companyId: string, dataUrl: string, width: number, height: number) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new HttpError(400, 'Upload a PNG, JPG or WebP image.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > LOGO_MAX_BYTES) throw new HttpError(413, 'That logo is too large. Use an image under 1.5 MB.');
  const mime = sniff(buf);
  if (!mime) throw new HttpError(400, 'That file isn’t a PNG, JPG or WebP image.');

  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 40);
  await prisma.$transaction([
    prisma.logo.upsert({
      where: { hash },
      update: {},
      create: { hash, mime, data: buf, width, height },
    }),
    prisma.company.update({ where: { id: companyId }, data: { logoHash: hash } }),
  ]);
  return hash;
}

export async function readLogo(hash: string) {
  return prisma.logo.findUnique({ where: { hash } });
}
