import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (!existsSync('.dev.vars')) {
  writeFileSync('.dev.vars', 'GUEST_SECRET=' + randomBytes(32).toString('hex') + '\n', {flag:'wx', mode:0o600});
}
