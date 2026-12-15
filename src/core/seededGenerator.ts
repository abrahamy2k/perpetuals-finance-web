const MASK = (1n << 64n) - 1n;

/**
 * A small deterministic random number generator (SplitMix64). The same seed
 * produces the same sequence on every platform, so the web and the native app
 * replay identical demo sessions. Mirrors `SeededGenerator` in the Swift core.
 */
export class SeededGenerator {
  private state: bigint;

  constructor(seed: bigint) {
    this.state = BigInt.asUintN(64, seed);
  }

  /** The next unsigned 64 bit value. */
  next(): bigint {
    this.state = (this.state + 0x9e3779b97f4a7c15n) & MASK;
    let mixed = this.state;
    mixed = ((mixed ^ (mixed >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    mixed = ((mixed ^ (mixed >> 27n)) * 0x94d049bb133111ebn) & MASK;
    return mixed ^ (mixed >> 31n);
  }
}
