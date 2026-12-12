import { describe, expect, it } from 'vitest';
import { secondPassFits } from '@/lib/pdf';

describe('secondPassFits', () => {
  it('prints twice when there is plenty of time', () => {
    expect(secondPassFits(10_000, 200_000)).toBe(true);
  });

  it('keeps the first print when the second would not finish in time', () => {
    expect(secondPassFits(100_000, 110_000)).toBe(false);
  });

  it('keeps a margin on top of the first print time', () => {
    expect(secondPassFits(40_000, 50_000)).toBe(false);
    expect(secondPassFits(40_000, 56_000)).toBe(true);
  });
});
