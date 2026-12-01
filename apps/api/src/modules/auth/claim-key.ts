import { createHash } from 'node:crypto';

/** Task 11.36: the SHA-256 of a one-time key of the bot, as `bot_claim_keys.key_hash` keeps it. */
export const claimKeyHash = (key: string): Buffer => createHash('sha256').update(key).digest();
