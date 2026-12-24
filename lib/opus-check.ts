// A paid check of the newer Opus on 3 finished items (Olya, 24 Dec 2026: "Да,
// запускай", at most 70 cents in all). Test copy only. Plain functions.
export const CHECK_MODEL = "claude-opus-5-6";
export const PLAN_KEY = "opus-check:plan";
export const RESULT_KEY = "opus-check:results";
export const LIMIT_USD = 0.7;

interface Tokens {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}
type Rates = { input: number; write: number; read: number; output: number };
// Dollars per million tokens, Anthropic's price page, 24 Dec 2026.
export const NEW: Rates = { input: 4, write: 5, read: 0.2, output: 20 };
export const OLD: Rates = { input: 5, write: 6.25, read: 0.5, output: 25 };

export const priceOf = (u: Tokens, r: Rates) =>
  (u.input_tokens * r.input +
    (u.cache_creation_input_tokens ?? 0) * r.write +
    (u.cache_read_input_tokens ?? 0) * r.read +
    u.output_tokens * r.output) /
  1e6;
export const newOpusUsd = (u: Tokens) => priceOf(u, NEW);

/** Room for the answer and the thinking; below MIN the listing may be cut off, so 0: not run. */
export const MAX_ANSWER = 8000;
export const MIN_ANSWER = 4500;
export function answerRoom(x: { rules: number; rest: number; warm: boolean; leftUsd: number }): number {
  const input = (x.rules * (x.warm ? NEW.read : NEW.write) + x.rest * NEW.input) / 1e6;
  // Counts are an estimate: 2% is kept back.
  const room = Math.floor(((x.leftUsd - input * 1.02) / NEW.output) * 1e6);
  return room < MIN_ANSWER ? 0 : Math.min(MAX_ANSWER, room);
}
