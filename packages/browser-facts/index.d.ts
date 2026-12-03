/** The facts, named as the gaming.session fields they fill. Anything the browser does not share is left out. */
export interface BrowserFacts {
  browser_timezone?: string;
  browser_languages?: string;
  screen_width?: number;
  screen_height?: number;
  pixel_ratio?: number;
  touch_points?: number;
  platform?: string;
  graphics_renderer?: string;
  automation_flag?: boolean;
  claimed_device_type?: 'mobile' | 'tablet' | 'desktop';
  claimed_brand?: string;
  claimed_model?: string;
  claimed_os?: string;
  claimed_os_version?: string;
  claimed_browser?: string;
  claimed_browser_version?: string;
  headless_flag?: boolean;
}

export interface CollectOptions {
  /** How long to wait for the phone model. Default 1000. */
  timeoutMs?: number;
  /** true reads again instead of reusing the first result. */
  fresh?: boolean;
}

export interface AttachOptions extends CollectOptions {
  /** Name of the hidden field. Default "flapjax_browser". */
  field?: string;
}

/** Collects the facts. Never rejects. */
export function collect(options?: CollectOptions): Promise<BrowserFacts>;
/** Adds a hidden field holding the facts as JSON to a login form. Returns the field, or null without a form. */
export function attach(form: HTMLFormElement | null | undefined, options?: AttachOptions): HTMLInputElement | null;
export const version: string;
/** The default hidden field name, "flapjax_browser". */
export const field: string;

declare const api: { version: string; field: string; collect: typeof collect; attach: typeof attach };
export default api;
