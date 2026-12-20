import { existsSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const localOrigins = 'ORIGINS=http://127.0.0.1:4185,http://localhost:5173,http://127.0.0.1:5173';

if (!existsSync('.dev.vars')) {
  writeFileSync(
    '.dev.vars',
    `GUEST_SECRET=${randomBytes(32).toString('hex')}\n${localOrigins}\n`,
    { flag: 'wx', mode: 0o600 }
  );
} else {
  const existing = readFileSync('.dev.vars', 'utf8');
  if (!/^ORIGINS=/m.test(existing)) {
    const prefix = existing.length && !existing.endsWith('\n') ? '\n' : '';
    appendFileSync('.dev.vars', `${prefix}${localOrigins}\n`);
  }
}
