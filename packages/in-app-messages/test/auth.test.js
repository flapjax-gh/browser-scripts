import { describe, it, expect, vi } from 'vitest';

const ctor = vi.fn();
vi.mock('pusher-js', () => ({
  default: class FakePusher {
    constructor(key, options) {
      ctor(key, options);
      this.subscribe = () => ({ bind() {}, unbind() {} });
      this.unsubscribe = () => {};
      this.disconnect = () => {};
    }
  },
}));

import { init } from '../src/index.js';

describe('pusher-js construction', () => {
  it('passes authEndpoint and authHeaders to channel authorization', () => {
    const h = init({
      key: 'k', cluster: 'eu', playerId: '7', authEndpoint: '/pusher/auth',
      authHeaders: { Authorization: 'Bearer abc' },
    });
    expect(ctor).toHaveBeenCalledWith('k', {
      cluster: 'eu',
      channelAuthorization: { endpoint: '/pusher/auth', headers: { Authorization: 'Bearer abc' } },
    });
    h.destroy();
  });

  it('sends playerToken as the player_token auth parameter, re-reading a function each time', () => {
    ctor.mockClear();
    let current = 'first';
    const h = init({ key: 'k', cluster: 'eu', playerId: '7', authEndpoint: 'https://listener.example/in-app/auth/org/5', playerToken: () => current });
    const options = ctor.mock.calls[0][1].channelAuthorization;
    expect(options.endpoint).toBe('https://listener.example/in-app/auth/org/5');
    expect(options.paramsProvider()).toEqual({ player_token: 'first' });
    current = 'second';
    expect(options.paramsProvider()).toEqual({ player_token: 'second' });
    h.destroy();

    ctor.mockClear();
    init({ key: 'k', cluster: 'eu', playerId: '7', authEndpoint: '/a', playerToken: 'fixed' }).destroy();
    expect(ctor.mock.calls[0][1].channelAuthorization.paramsProvider()).toEqual({ player_token: 'fixed' });

    ctor.mockClear();
    init({ key: 'k', cluster: 'eu', playerId: '7', authEndpoint: '/a', playerToken: () => { throw new Error('x'); } }).destroy();
    expect(ctor.mock.calls[0][1].channelAuthorization.paramsProvider()).toEqual({ player_token: '' });
  });
});
