import { runReminders } from './reminders.ts';
import { runRecurring } from './recurring.ts';

// background jobs, every 10 min. JOBS=off on extra servers
const EVERY = 10 * 60e3;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const made = await runRecurring();
    const reminded = await runReminders();
    if (made || reminded) console.log(`Jobs: ${made} recurring invoice(s) made, ${reminded} reminder(s) sent`);
  } catch (e) {
    console.error('Background jobs failed', e);
  } finally {
    running = false;
  }
}

export function startJobs() {
  if (process.env.JOBS === 'off') return () => {};
  const first = setTimeout(tick, 60e3);
  const timer = setInterval(tick, EVERY);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
