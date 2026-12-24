import { createApp } from './app';

// Inline icon avoids a host-root favicon request under the Pages base path.
const icon = document.createElement('link'); icon.rel = 'icon';
icon.href = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="26" font-size="28">⚓</text></svg>')}`;
document.head.appendChild(icon);
// The voyage checkpoints to localStorage (see src/save.ts); inaccessible storage
// is handled inside the store and play continues without saving.
createApp({ root: document.querySelector<HTMLDivElement>('#app')! });
