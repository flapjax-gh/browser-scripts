// Compiled, never run: checks that the published types accept the documented usage.
import { init, version, type Handle, type VisualMessage } from '../index';

const handle: Handle = init({
  key: 'k', cluster: 'us2', playerId: 'player-1', authEndpoint: '/pusher/auth',
  playerToken: () => 'token',
  onAction: (action: string, message: VisualMessage) => { void action; void message.content; },
  onSignal: (key, values) => { void key; void values; },
});
const off: () => void = handle.on<{ balance: number }>('refresh_balance', (values) => { void values.balance; });
off();
handle.destroy();
const v: string = version;
void v;
// @ts-expect-error unknown option values are refused
init({ playerId: {} });
