type Reader<T> = (from: bigint, to: bigint) => Promise<T[]>;

// Inclusive windows. Never treat a missing range as an empty result.
export async function readRange<T>(read: Reader<T>, from: bigint, to: bigint, first = false): Promise<T[]> {
  try { return await read(from, to); }
  catch (e) {
    if (to - from < 512n) return read(from, to);
    const mid = (from + to) / 2n;
    const left = await readRange(read, from, mid, first);
    if (first && left.length) return left;
    return left.concat(await readRange(read, mid + 1n, to, first));
  }
}

// A request can complete only once. Start near payment and stop immediately on a match.
export async function firstLog<T>(read: Reader<T>, from: bigint, head: bigint): Promise<T | undefined> {
  let width = 512n;
  for (let f = from < 0n ? 0n : from; f <= head; f += width) {
    if (f > from) width = 4096n;
    const logs = await readRange(read, f, f + width - 1n < head ? f + width - 1n : head, true);
    if (logs.length) return logs[0];
  }
}
