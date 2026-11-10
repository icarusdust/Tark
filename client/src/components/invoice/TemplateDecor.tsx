import { createContext, useContext, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { InvoiceTemplate } from '@smartbills/shared';

// two parts: 'page' (top band, snow, the 8) and 'corner' (art above the bank details), so screen and pdf match
type Part = 'page' | 'corner';
const PartCtx = createContext<Part>('page');

export function TemplateDecor({ template, part = 'page' }: { template: InvoiceTemplate; part?: Part }) {
  const theme =
    template === 'christmas' ? <Christmas /> :
    template === 'halloween' ? <Halloween /> :
    template === 'womens-day' ? <WomensDay /> :
    template === 'estonia' ? <Estonia /> : null;
  return theme && <PartCtx.Provider value={part}>{theme}</PartCtx.Provider>;
}

function OnPage({ children }: { children: ReactNode }) {
  return useContext(PartCtx) === 'page' ? <>{children}</> : null;
}

function Band({ id, w, children }: { id: string; w: number; children: ReactNode }) {
  if (useContext(PartCtx) !== 'page') return null;
  return (
    <svg className="decor-band" height="30" aria-hidden="true">
      <defs>
        <pattern id={id} width={w} height="30" patternUnits="userSpaceOnUse">{children}</pattern>
      </defs>
      <rect width="100%" height="30" fill={`url(#${id})`} />
    </svg>
  );
}

function Corner({ children, w = 150, h = 96 }: { children: ReactNode; w?: number; h?: number }) {
  if (useContext(PartCtx) !== 'corner') return null;
  return (
    <motion.svg
      className="decor-corner" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}
    >
      {children}
    </motion.svg>
  );
}

// christmas
const FLAKES = [6, 14, 23, 31, 42, 50, 58, 67, 76, 84, 91, 97];

function Christmas() {
  const reduce = useReducedMotion();
  return (
    <>
      <Band id="tpl-garland" w={80}>
        <path d="M0 9 Q20 17 40 9 T80 9" fill="none" stroke="#1f6f4a" strokeWidth="5" strokeLinecap="round" />
        <path d="M6 10 l-3 -5 M14 13 l2 -6 M26 13 l-2 -6 M34 10 l3 -5 M46 7 l-3 -5 M54 4 l2 5 M66 7 l-2 5 M74 9 l3 -5" stroke="#2f8a5f" strokeWidth="2" strokeLinecap="round" />
        <line x1="20" y1="13" x2="20" y2="17" stroke="#8a6d1d" strokeWidth="1" />
        <circle cx="20" cy="22" r="6" fill="#b3261e" />
        <circle cx="18" cy="20" r="1.6" fill="#fff" opacity=".7" />
        <line x1="60" y1="9" x2="60" y2="14" stroke="#8a6d1d" strokeWidth="1" />
        <circle cx="60" cy="18" r="4.5" fill="#d4a017" />
      </Band>
      {!reduce && (
        <OnPage>
        <div className="decor-snow" aria-hidden="true">
          {FLAKES.map((x, i) => (
            <motion.i
              key={x}
              style={{ left: `${x}%`, width: 4 + (i % 3) * 2, height: 4 + (i % 3) * 2 }}
              initial={{ top: '-4%', opacity: 0 }}
              animate={{ top: '104%', opacity: [0, 0.9, 0.9, 0], x: [0, 8, -6, 4] }}
              transition={{ duration: 9 + (i % 5) * 1.6, delay: (i * 0.9) % 7, repeat: Infinity, ease: 'linear' }}
            />
          ))}
        </div>
        </OnPage>
      )}
      <Corner>
        <path d="M70 70 C52 52 40 62 26 48 C44 46 48 36 62 44 C60 30 74 26 78 40 C86 30 98 36 92 50 C106 50 108 64 92 66 C98 80 84 84 78 72 Z" fill="#1f6f4a" />
        <path d="M78 72 C92 58 112 62 128 52 C120 70 132 74 120 86 C110 78 100 88 92 80 Z" fill="#2f8a5f" />
        <circle cx="76" cy="64" r="7" fill="#b3261e" />
        <circle cx="88" cy="70" r="6" fill="#c8372d" />
        <circle cx="72" cy="76" r="5.5" fill="#9d1f18" />
        <circle cx="74" cy="62" r="2" fill="#fff" opacity=".6" />
      </Corner>
    </>
  );
}

// halloween
const BAT = 'M0 6 Q4 0 8 4 Q10 0 12 3 Q14 0 16 4 Q20 0 24 6 Q18 5 16 9 Q14 7 12 9 Q10 7 8 9 Q6 5 0 6Z';

function Halloween() {
  return (
    <>
      <Band id="tpl-bats" w={96}>
        <path d={BAT} transform="translate(10 8)" fill="#3b2156" />
        <path d={BAT} transform="translate(58 14) scale(.7)" fill="#3b2156" opacity=".8" />
        <circle cx="44" cy="8" r="1.4" fill="#d9581a" />
        <circle cx="88" cy="22" r="1.2" fill="#d9581a" />
        <circle cx="4" cy="24" r="1" fill="#3b2156" />
      </Band>
      <Corner w={170} h={110}>
        <ellipse cx="96" cy="78" rx="30" ry="24" fill="#d9581a" />
        <ellipse cx="78" cy="80" rx="18" ry="22" fill="#e26a2c" />
        <ellipse cx="114" cy="80" rx="18" ry="22" fill="#c94e14" />
        <ellipse cx="96" cy="80" rx="12" ry="24" fill="#e8742f" />
        <path d="M93 56 q2 -10 8 -12" stroke="#4a5d23" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M84 76 l6 -6 l6 6 Z M100 76 l6 -6 l6 6 Z" fill="#3b2156" />
        <path d="M82 88 q14 10 28 0 l-4 4 l-4 -3 l-4 4 l-4 -4 l-4 4 l-4 -4 Z" fill="#3b2156" />
        <motion.path
          d={BAT} fill="#3b2156"
          initial={{ x: 20, y: 18 }}
          animate={{ x: [20, 36, 20], y: [18, 10, 18] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.path
          d={BAT} fill="#3b2156" opacity=".7"
          initial={{ x: 130, y: 12, scale: 0.7 }}
          animate={{ x: [130, 118, 130], y: [12, 20, 12], scale: 0.7 }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
        />
      </Corner>
    </>
  );
}

// 8 march
function WomensDay() {
  return (
    <>
      <Band id="tpl-mimosa" w={70}>
        <path d="M2 24 Q20 6 40 14 Q55 20 68 8" fill="none" stroke="#6b8e23" strokeWidth="1.6" />
        {[[12, 15], [17, 11], [22, 13], [27, 9], [32, 12], [46, 16], [52, 13], [58, 15], [63, 10]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3" fill="#f2c200" />
        ))}
        <circle cx="22" cy="18" r="2.4" fill="#f7d443" />
        <circle cx="52" cy="19" r="2.4" fill="#f7d443" />
      </Band>
      <OnPage><div className="decor-eight" aria-hidden="true">8</div></OnPage>
      <Corner w={150} h={110}>
        <path d="M60 108 Q62 70 70 46" stroke="#4f7d2a" strokeWidth="3" fill="none" />
        <path d="M86 108 Q86 74 92 40" stroke="#4f7d2a" strokeWidth="3" fill="none" />
        <path d="M110 108 Q108 78 114 54" stroke="#4f7d2a" strokeWidth="3" fill="none" />
        <path d="M62 108 Q40 84 52 66 Q60 86 70 98 Z" fill="#5f9a33" />
        <path d="M108 108 Q130 90 126 70 Q114 86 104 98 Z" fill="#5f9a33" />
        <path d="M60 46 Q60 30 66 34 Q70 26 74 34 Q80 30 80 46 Q80 56 70 56 Q60 56 60 46Z" fill="#c2185b" />
        <path d="M82 40 Q82 22 88 26 Q92 18 96 26 Q102 22 102 40 Q102 50 92 50 Q82 50 82 40Z" fill="#e05591" />
        <path d="M104 54 Q104 38 110 42 Q114 34 118 42 Q124 38 124 54 Q124 64 114 64 Q104 64 104 54Z" fill="#a3124a" />
        {[[30, 92], [36, 86], [42, 94], [36, 98], [130, 34], [136, 40], [128, 44]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="3.4" fill="#f2c200" />
        ))}
      </Corner>
    </>
  );
}

// estonian
const EE_BLUE = '#0072ce';

// kaheksakand (two overlapping squares)
function star8(cx: number, cy: number, r: number) {
  const inner = r * 0.7654; // where the two squares' edges cross
  const pts: string[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : inner;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function Estonia() {
  return (
    <>
      {/* kirivöö-ish band */}
      <Band id="tpl-kirivoo" w={48}>
        <line x1="0" y1="2.5" x2="48" y2="2.5" stroke={EE_BLUE} strokeWidth="2" />
        <line x1="0" y1="27.5" x2="48" y2="27.5" stroke={EE_BLUE} strokeWidth="2" />
        <polygon points="24,5 35,15 24,25 13,15" fill={EE_BLUE} />
        <polygon points="24,9 31,15 24,21 17,15" fill="#fff" />
        <rect x="21.5" y="12.5" width="5" height="5" fill="#111" transform="rotate(45 24 15)" />
        <polygon points="0,9 6,15 0,21" fill="#111" />
        <polygon points="48,9 42,15 48,21" fill="#111" />
        <path d="M6 6 l3 3 M9 6 l-3 3 M39 21 l3 3 M42 21 l-3 3" stroke={EE_BLUE} strokeWidth="1.3" />
      </Band>
      <Corner w={170} h={110}>
        <line x1="22" y1="22" x2="22" y2="106" stroke="#5b6174" strokeWidth="2.5" strokeLinecap="round" />
        <motion.g
          style={{ originX: '22px', originY: '24px' }}
          animate={{ skewY: [0, -3, 0, 2, 0], scaleX: [1, 0.97, 1, 0.98, 1] }}
          transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect x="23" y="24" width="54" height="12" fill={EE_BLUE} />
          <rect x="23" y="36" width="54" height="12" fill="#111" />
          <rect x="23" y="48" width="54" height="12" fill="#fff" stroke="#d6dbe5" strokeWidth="1" />
        </motion.g>
        <motion.g
          initial={{ rotate: -22.5, opacity: 0 }}
          animate={{ rotate: 0, opacity: 1 }}
          transition={{ duration: 0.9, delay: 0.3 }}
          style={{ originX: '124px', originY: '62px' }}
        >
          <polygon points={star8(124, 62, 38)} fill={EE_BLUE} />
          <polygon points={star8(124, 62, 27)} fill="#fff" />
          <polygon points={star8(124, 62, 18)} fill="#111" />
          <rect x="118" y="56" width="12" height="12" fill="#fff" transform="rotate(45 124 62)" />
          <rect x="121.5" y="59.5" width="5" height="5" fill={EE_BLUE} transform="rotate(45 124 62)" />
        </motion.g>
      </Corner>
    </>
  );
}
