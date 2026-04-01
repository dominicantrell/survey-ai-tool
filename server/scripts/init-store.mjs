import { ensureStore } from '../lib/store.mjs';

const storePath = ensureStore();
console.log(`Store ready: ${storePath}`);
