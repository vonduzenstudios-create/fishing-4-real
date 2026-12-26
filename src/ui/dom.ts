export type Attrs = Record<string, string | boolean | ((e: Event) => void)>;
export type Kid = Node | string | null | false | undefined;
/** Build an element. Text goes in as text, never as markup. Empty kids are left out. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Kid[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k, v);
    else if (typeof v === 'boolean') e.toggleAttribute(k, v);
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter((k): k is Node | string => !!k));
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string> = {}, ...kids: Node[]) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
export const percent = (part: number) => `${(Math.min(1, Math.max(0, part)) * 100).toFixed(1)}%`;
export const bar = (part: number, cls = 'bar') => { const i = el('i'); i.style.width = percent(part); return el('div', { class: cls }, i); };

/**
 * Put new content into an element and keep what the player was at: the focus, by `data-key`, and how far each list was
 * scrolled, by `data-scroll`.
 */
export function swap(parent: HTMLElement, ...kids: Kid[]) {
  const active = document.activeElement as HTMLElement | null, focus = active && parent.contains(active) ? active.dataset.key : undefined;
  const lists = new Map([...parent.querySelectorAll<HTMLElement>('[data-scroll]')].map((l) => [l.dataset.scroll!, [l.scrollTop, l.scrollLeft]]));
  const own = [parent.scrollTop, parent.scrollLeft];
  parent.replaceChildren(...kids.filter((k): k is Node | string => !!k));
  [parent.scrollTop, parent.scrollLeft] = own;
  for (const l of parent.querySelectorAll<HTMLElement>('[data-scroll]')) { const at = lists.get(l.dataset.scroll!); if (at) [l.scrollTop, l.scrollLeft] = at; }
  if (focus) parent.querySelector<HTMLElement>(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
}
/** A row of choices of which one is on. */
export function choice<T extends string>(label: string, options: [T, Kid][], on: T, pick: (v: T) => void, cls = 'choice') {
  return el('div', { class: cls, role: 'group', 'aria-label': label }, ...options.map(([id, name]) => el('button', { 'data-key': `${label}-${id}`, 'aria-pressed': String(id === on), click: () => pick(id) }, name)));
}
