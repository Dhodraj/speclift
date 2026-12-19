/** The clock. Domain code never reads it; a `Timestamp` arrives as an argument. */
import { timestamp, type Timestamp } from '../domain/index.ts';
import type { Clock } from '../application/ports.ts';

export const nodeClock: Clock = {
  now: (): Timestamp => timestamp(new Date().toISOString()),
};

export const today = (): string => new Date().toLocaleDateString('en-CA');
