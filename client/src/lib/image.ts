import { LOGO_MAX_BYTES } from '@smartbills/shared';

export interface PreparedLogo {
  dataUrl: string;
  width: number;
  height: number;
}

const ACCEPT = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/gif'];
export const LOGO_ACCEPT = ACCEPT.join(',');

// enough for a letterhead, sharp on retina at ~56px
const MAX_W = 800;
const MAX_H = 320;

// decode, trim transparent edges, scale, re-encode as png (jpeg for big photos). svgs get rasterised here so the server never sees one
export async function prepareLogo(file: File): Promise<PreparedLogo> {
  if (!ACCEPT.includes(file.type)) throw new Error('Use a PNG, JPG, WebP, GIF or SVG image.');
  if (file.size > 10_000_000) throw new Error('That file is over 10 MB. Use a smaller image.');

  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    // size-less svgs report 0 (or 150x150 in some browsers)
    if (file.type === 'image/svg+xml' && (!w || !h)) {
      w = 600;
      h = 240;
    }
    if (!w || !h) throw new Error('That image couldn’t be read. Try exporting it as a PNG.');

    // full scale (capped) so trimming sees real pixels
    const scale0 = Math.min(1, 2000 / Math.max(w, h)) * (file.type === 'image/svg+xml' ? Math.max(1, MAX_H / h) : 1);
    const c0 = canvas(Math.round(w * scale0), Math.round(h * scale0));
    const x0 = c0.getContext('2d')!;
    x0.drawImage(img, 0, 0, c0.width, c0.height);

    const box = opaqueBounds(x0, c0.width, c0.height);
    const scale = Math.min(1, MAX_W / box.w, MAX_H / box.h);
    const out = canvas(Math.max(1, Math.round(box.w * scale)), Math.max(1, Math.round(box.h * scale)));
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c0, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);

    let dataUrl = out.toDataURL('image/png');
    if (bytes(dataUrl) > LOGO_MAX_BYTES * 0.9) dataUrl = out.toDataURL('image/jpeg', 0.9);
    if (bytes(dataUrl) > LOGO_MAX_BYTES) throw new Error('That logo is still too large after resizing. Try a simpler image.');
    return { dataUrl, width: out.width, height: out.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function load(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image couldn’t be read. Try exporting it as a PNG.'));
    img.src = src;
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const bytes = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

// so padding around the logo doesn't make it tiny on the invoice
function opaqueBounds(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let top = h, left = w, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return { x: 0, y: 0, w, h }; // fully transparent: keep as is
  const pad = 2;
  const x = Math.max(0, left - pad);
  const y = Math.max(0, top - pad);
  return { x, y, w: Math.min(w, right + pad + 1) - x, h: Math.min(h, bottom + pad + 1) - y };
}
