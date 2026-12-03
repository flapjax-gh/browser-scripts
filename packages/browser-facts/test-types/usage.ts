// Compiled, never run: checks that the published types accept the documented usage.
import FlapjaxBrowser, { collect, attach, version, field, type BrowserFacts } from '../index';

collect({ timeoutMs: 500 }).then((facts: BrowserFacts) => { void facts.browser_timezone; });
const input: HTMLInputElement | null = attach(document.querySelector('form'), { field: 'facts' });
void input; void version; void field; void FlapjaxBrowser.collect;
