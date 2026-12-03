export type MessageType = 'toast' | 'popup' | 'popover' | 'signal';

export type ToastPosition = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';

export interface MessageOptions {
  /** Toast: how long it stays. Absent = 8000, 0 = until closed. */
  duration_ms?: number;
  /** Toast: where it stacks. Default top-right. */
  position?: ToastPosition;
  /** Default width. A top-level element with its own fixed width overrides it. */
  size?: 'small' | 'medium' | 'large';
  /** Popover: the value of the element's data-flapjax-anchor attribute. */
  anchor?: string;
  /** Popover: preferred side of the element. Default bottom. */
  side?: 'bottom' | 'top' | 'left' | 'right';
  [key: string]: unknown;
}

/** A toast, pop-up or popover. `content` is HTML, already sanitized when your code receives it. */
export interface VisualMessage {
  v: 1;
  id?: string;
  type: 'toast' | 'popup' | 'popover';
  content: string;
  options?: MessageOptions;
}

/** A silent event for your own code. Nothing is shown. */
export interface SignalMessage<V = Record<string, unknown>> {
  v: 1;
  id?: string;
  type: 'signal';
  key: string;
  values?: V;
}

export type Message = VisualMessage | SignalMessage;

/** The part of a pusher-js client this script uses. Pass your own to share one connection. */
export interface PusherLike {
  subscribe(channelName: string): { bind(event: string, fn: (data: unknown) => void): unknown; unbind(event: string, fn: (data: unknown) => void): unknown };
  unsubscribe(channelName: string): void;
  disconnect(): void;
}

export interface InitOptions {
  /** Your Pusher app key. */
  key?: string;
  /** Your Pusher cluster, for example "eu" or "us2". */
  cluster?: string;
  /** The logged-in player's external id in Flapjax. Required unless `channels` is given. */
  playerId?: string | number;
  /** The address that signs the player's private channel: your backend, or the Flapjax sign-in address. */
  authEndpoint?: string;
  /** Extra headers for the auth request, for sites that use a bearer token instead of cookies. */
  authHeaders?: Record<string, string>;
  /** Player token for the Flapjax sign-in address. A function is read again on every auth request. */
  playerToken?: string | (() => string | null | undefined) | null;
  /** Replaces the default ["private-player-<playerId>"]. Keep the player's own channel in the list. */
  channels?: string[];
  /** Replaces the built-in UI. Signals do not go through it. */
  render?: (message: VisualMessage) => void;
  /** Called for every signal. */
  onSignal?: (key: string, values: Record<string, unknown>, message: SignalMessage) => void;
  /** Called when the player clicks an element with a non-empty data-flapjax-action. */
  onAction?: (action: string, message: VisualMessage) => void;
  /** Your own pusher-js client. The script then opens no connection of its own. */
  pusher?: PusherLike;
}

export interface Handle {
  /** Listens for one signal key. Returns a function that stops listening. */
  on<V = Record<string, unknown>>(signalKey: string, fn: (values: V, message: SignalMessage<V>) => void): () => void;
  /** Closes the connection and removes every open message. Call it on logout. */
  destroy(): void;
}

/** Starts listening for the player's messages. Safe to call during server-side rendering: it does nothing there. */
export function init(options?: InitOptions): Handle;

/** The package version. */
export const version: string;
