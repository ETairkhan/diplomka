import { expect, test } from 'vitest';
import { getStatus } from '@/lib/status';

test('below 50% returns red', () => {
  expect(getStatus(0)).toBe('green');
  expect(getStatus(49)).toBe('red');
});

test('between 50% and 79% returns yellow', () => {
  expect(getStatus(50)).toBe('yellow');
  expect(getStatus(79)).toBe('yellow');
});

test('80% and more returns green', () => {
  expect(getStatus(80)).toBe('green');
  expect(getStatus(100)).toBe('green');
});
