export type Attrs = Record<string, string | boolean | ((e: Event) => void)>;
/** Build an element. Text goes in as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k, v);
    else if (typeof v === 'boolean') e.toggleAttribute(k, v);
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}
export const bar = (part: number) => { const i = el('i'); i.style.width = `${Math.round(Math.min(1, Math.max(0, part)) * 100)}%`; return el('div', { class: 'bar' }, i); };
