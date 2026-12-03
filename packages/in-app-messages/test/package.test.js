import { describe, it, expect } from 'vitest';
import * as api from '../src/index.js';

describe('package surface', () => {
  it('exports init and a version', () => {
    expect(typeof api.init).toBe('function');
    expect(typeof api.version).toBe('string');
    expect(Object.keys(api).sort()).toEqual(['init', 'version']);
  });
});
