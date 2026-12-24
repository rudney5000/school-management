import { describe, expect, it } from 'vitest';
import { formatResult } from './formatResult';

describe('a result in the unit of the school', () => {
  it('reads a percentage', () => {
    expect(formatResult(75, 'percent')).toBe('75 %');
    expect(formatResult(66.666, 'percent')).toBe('66.7 %');
  });

  it('reads a mark out of 20', () => {
    expect(formatResult(75, 'out_of_20')).toBe('15/20');
    expect(formatResult(52.5, 'out_of_20')).toBe('10.5/20');
  });

  it('keeps zero and a full mark', () => {
    expect(formatResult(0, 'percent')).toBe('0 %');
    expect(formatResult(100, 'out_of_20')).toBe('20/20');
  });
});
