import { useRef, useState, type DragEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LOGO_ACCEPT, prepareLogo, type PreparedLogo } from '../lib/image';
import { ease } from './ui';

interface Props {
  // server url or local data url
  value: string | null;
  onChange: (logo: PreparedLogo | null) => void;
  busy?: boolean;
}

// resized + re-encoded in the browser before upload
export function LogoUpload({ value, onChange, busy }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setWorking(true);
    try {
      onChange(await prepareLogo(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
      if (input.current) input.current.value = '';
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files?.[0]);
  };

  const loading = busy || working;

  return (
    <div className="logo-up">
      <motion.button
        type="button"
        className={`logo-drop ${over ? 'over' : ''} ${value ? 'has' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        animate={{ scale: over ? 1.02 : 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 26 }}
        aria-label={value ? 'Replace logo' : 'Upload logo'}
        disabled={loading}
      >
        <AnimatePresence mode="wait" initial={false}>
          {value ? (
            <motion.img
              key={value}
              src={value}
              alt="Your logo"
              initial={{ opacity: 0, scale: 0.9, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.3, ease }}
            />
          ) : (
            <motion.span key="empty" className="logo-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" />
              </svg>
              <b>Drop your logo here</b>
              <small>or click to choose · PNG, JPG, SVG or WebP</small>
            </motion.span>
          )}
        </AnimatePresence>
        {loading && <span className="logo-busy">{working ? 'Preparing…' : 'Uploading…'}</span>}
      </motion.button>

      <input ref={input} type="file" accept={LOGO_ACCEPT} hidden onChange={(e) => void take(e.target.files?.[0])} />

      <div className="logo-actions">
        <button type="button" className="btn small" onClick={() => input.current?.click()} disabled={loading}>
          {value ? 'Replace' : 'Choose file'}
        </button>
        {value && (
          <button type="button" className="btn small ghost danger" onClick={() => onChange(null)} disabled={loading}>
            Remove
          </button>
        )}
      </div>
      <p className="hint" style={{ margin: 0 }}>
        A wide logo on a transparent background looks best. Empty space around it is trimmed automatically.
      </p>
      <AnimatePresence>
        {error && (
          <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
