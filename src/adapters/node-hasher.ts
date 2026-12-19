/**
 * SHA-256, hex. Injected wherever the domain needs a digest, because `domain/` imports nothing
 * from `node:` and the partition has to stay a pure function of its inputs.
 */
import { createHash } from 'node:crypto';

import type { Hasher } from '../application/ports.ts';

export const nodeHasher: Hasher = {
  digest: (input) => createHash('sha256').update(input).digest('hex'),
};
