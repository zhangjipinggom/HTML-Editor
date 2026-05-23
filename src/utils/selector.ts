export function computeUniqueSelector(el: Element): string {
  const doc = el.ownerDocument;
  if (!doc) return '';

  // L1: id
  if (el.id) return `#${CSS.escape(el.id)}`;

  const tag = el.tagName.toLowerCase();

  // L2: tag.class combination, verify uniqueness
  if (el.classList.length > 0) {
    const cls = Array.from(el.classList)
      .map((c) => `.${CSS.escape(c)}`)
      .join('');
    const sel = `${tag}${cls}`;
    try {
      if (doc.querySelectorAll(sel).length === 1) return sel;
    } catch {
      // invalid selector, fall through
    }
  }

  // L3: build path with nth-of-type
  const path: string[] = [];
  let current: Element | null = el;

  while (current && current !== doc.body && current !== doc.documentElement) {
    const parent = current.parentElement;
    if (!parent) break;

    const tagName = current.tagName.toLowerCase();
    const cls = current.classList.length
      ? '.' +
        Array.from(current.classList)
          .map((c) => CSS.escape(c))
          .join('.')
      : '';

    const siblings = Array.from(parent.children).filter(
      (s) => s.tagName === current!.tagName
    );
    const nth = siblings.indexOf(current) + 1;

    path.unshift(
      siblings.length === 1
        ? `${tagName}${cls}`
        : `${tagName}${cls}:nth-of-type(${nth})`
    );
    current = parent;
  }

  return path.join(' > ') || tag;
}

export function locateInSource(
  html: string,
  selector: string,
  nthIndex: number
): { start: number; end: number; outerHTML: string } | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = doc.querySelectorAll(selector);
  if (nodes.length === 0) return null;

  const target = nodes[Math.min(nthIndex, nodes.length - 1)];
  const outerHTML = target.outerHTML;
  if (!outerHTML) return null;

  let pos = -1;
  for (let i = 0; i <= nthIndex; i++) {
    pos = html.indexOf(outerHTML, pos + 1);
    if (pos === -1) return null;
  }

  return { start: pos, end: pos + outerHTML.length, outerHTML };
}

export function getNthIndex(el: Element): number {
  const parent = el.parentElement;
  if (!parent) return 0;
  const siblings = Array.from(parent.children).filter(
    (s) => s.tagName === el.tagName
  );
  return siblings.indexOf(el);
}

export function findSourceLine(
  html: string,
  selector: string,
  currentHtml: string
): { line: number; start: number; end: number } | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = doc.querySelectorAll(selector);
  if (nodes.length === 0) return null;

  // Find the matching node by comparing outerHTML prefix
  let target: Element | null = null;
  for (const node of nodes) {
    if (node.outerHTML.substring(0, Math.min(100, node.outerHTML.length)) ===
        currentHtml.substring(0, Math.min(100, currentHtml.length))) {
      target = node;
      break;
    }
  }
  if (!target) target = nodes[0];

  const outerHTML = target.outerHTML;
  if (!outerHTML) return null;

  // Find position in source
  const pos = html.indexOf(outerHTML);
  if (pos === -1) return null;

  const before = html.substring(0, pos);
  const line = before.split('\n').length;
  const start = pos;
  const end = pos + outerHTML.length;

  return { line, start, end };
}
