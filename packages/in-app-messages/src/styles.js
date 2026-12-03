// Default styles, injected inside the shadow root only. Clients brand them by
// setting these CSS variables on :root (custom properties inherit into shadow DOM):
//   --flapjax-bg, --flapjax-fg, --flapjax-accent, --flapjax-accent-fg,
//   --flapjax-border, --flapjax-radius, --flapjax-font, --flapjax-z, --flapjax-shadow
export const CSS = `
.fj-root {
  all: initial;
  --fj-bg: var(--flapjax-bg, #ffffff);
  --fj-fg: var(--flapjax-fg, #1a1a1a);
  --fj-accent: var(--flapjax-accent, #2563eb);
  --fj-accent-fg: var(--flapjax-accent-fg, #ffffff);
  --fj-border: var(--flapjax-border, #d4d4d8);
  --fj-radius: var(--flapjax-radius, 10px);
  --fj-font: var(--flapjax-font, system-ui, -apple-system, "Segoe UI", sans-serif);
  --fj-z: var(--flapjax-z, 2147483000);
  --fj-shadow: var(--flapjax-shadow, 0 8px 28px rgba(0, 0, 0, 0.22));
  display: block;
  font-family: var(--fj-font);
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: normal;
  text-align: left;
  direction: ltr;
  color: var(--fj-fg);
}
.fj-root * { box-sizing: border-box; }
.fj-root button, .fj-root a { font: inherit; color: inherit; line-height: inherit; letter-spacing: inherit; }
.fj-toasts {
  position: fixed; z-index: var(--fj-z); pointer-events: none;
  display: flex; flex-direction: column; gap: 8px; max-width: calc(100vw - 32px);
}
.fj-top-left { top: 16px; left: 16px; align-items: flex-start; }
.fj-top-center { top: 16px; left: 16px; right: 16px; align-items: center; }
.fj-top-right { top: 16px; right: 16px; align-items: flex-end; }
.fj-bottom-left { bottom: 16px; left: 16px; align-items: flex-start; flex-direction: column-reverse; }
.fj-bottom-center { bottom: 16px; left: 16px; right: 16px; align-items: center; flex-direction: column-reverse; }
.fj-bottom-right { bottom: 16px; right: 16px; align-items: flex-end; flex-direction: column-reverse; }
.fj-toast, .fj-popover, .fj-dialog {
  background: var(--fj-bg); color: var(--fj-fg);
  border: 1px solid var(--fj-border); border-radius: var(--fj-radius);
  box-shadow: var(--fj-shadow); position: relative;
}
.fj-toast { width: min(360px, calc(100vw - 32px)); pointer-events: auto; padding: 12px 36px 12px 14px; }
.fj-content { font-size: 14px; line-height: 1.45; margin: 0; word-wrap: break-word; overflow-wrap: anywhere; }
.fj-content > :first-child { margin-top: 0; }
.fj-content > :last-child { margin-bottom: 0; }
.fj-dialog .fj-content { padding-right: 24px; }
.fj-close {
  position: absolute; top: 6px; right: 6px; width: 26px; height: 26px; border: 0;
  background: transparent; color: inherit; font-size: 18px; line-height: 1; cursor: pointer;
  border-radius: 6px; opacity: 0.65;
}
.fj-close:hover { opacity: 1; }
.fj-overlay {
  position: fixed; inset: 0; z-index: var(--fj-z); background: rgba(0, 0, 0, 0.5);
  display: flex; align-items: center; justify-content: center; padding: 16px;
}
.fj-dialog { width: min(480px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 22px 24px; }
.fj-dialog:focus { outline: none; }
.fj-popover { position: fixed; z-index: var(--fj-z); width: min(300px, calc(100vw - 16px)); padding: 12px 36px 12px 14px; }
.fj-toast.fj-small { width: min(280px, calc(100vw - 32px)); }
.fj-toast.fj-large { width: min(480px, calc(100vw - 32px)); }
.fj-dialog.fj-small { width: min(360px, 100%); }
.fj-dialog.fj-large { width: min(640px, 100%); }
.fj-popover.fj-small { width: min(240px, calc(100vw - 16px)); }
.fj-popover.fj-large { width: min(400px, calc(100vw - 16px)); }
.fj-toast.fj-fit { width: fit-content; max-width: calc(100vw - 32px); }
.fj-dialog.fj-fit { width: fit-content; max-width: 100%; }
.fj-popover.fj-fit { width: fit-content; max-width: calc(100vw - 16px); }
.fj-toast.fj-bare, .fj-popover.fj-bare, .fj-dialog.fj-bare {
  background: transparent; border: 0; padding: 0; box-shadow: none; overflow: visible;
}
.fj-bare .fj-content { padding-right: 0; }
.fj-bare .fj-content > * { box-shadow: var(--fj-shadow); }
.fj-bare .fj-close { top: 8px; right: 8px; color: var(--fj-close-color, inherit); opacity: 0.8; }
.fj-small .fj-content { font-size: 13px; }
.fj-large .fj-content { font-size: 16px; }
.fj-buttons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; justify-content: flex-end; }
/* .fj-root prefix: must beat the .fj-root a colour reset, or a link button gets the body text colour. */
.fj-root .fj-btn {
  display: inline-block; padding: 8px 14px; border-radius: calc(var(--fj-radius) - 2px);
  border: 1px solid var(--fj-accent); background: var(--fj-accent); color: var(--fj-accent-fg);
  font-size: 14px; cursor: pointer; text-decoration: none;
}
.fj-root .fj-btn:hover { filter: brightness(1.08); }
@keyframes fj-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes fj-fade-out { from { opacity: 1; } to { opacity: 0; } }
.fj-toast, .fj-popover, .fj-overlay { animation: fj-fade-in 160ms ease-out both; }
.fj-root .fj-leaving { animation: fj-fade-out 160ms ease-in both; pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .fj-toast, .fj-popover, .fj-overlay, .fj-root .fj-leaving { animation: none; }
}
`;
