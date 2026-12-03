// Module entry, for import and require(). Sets no global.
import { create } from './core.js';

const api = create(typeof window !== 'undefined' ? window : {});

export const version = api.version;
export const field = api.field;
export const collect = api.collect;
export const attach = api.attach;
export default api;
