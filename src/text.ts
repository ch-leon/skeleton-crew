const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text for HTML templates; restored save text must never become markup. */
export function escapeHtml(value: string | number): string { return String(value).replace(/[&<>"']/g, c => ENTITIES[c]); }
