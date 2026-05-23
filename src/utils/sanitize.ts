import DOMPurify from 'dompurify';

export function sanitizeHTML(dirty: string): string {
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      'html', 'head', 'body', 'title', 'meta', 'link', 'style',
      'div', 'span', 'p', 'a', 'img', 'ul', 'ol', 'li',
      'table', 'thead', 'tbody', 'tr', 'td', 'th',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'section', 'header', 'footer', 'nav', 'main', 'article', 'aside',
      'form', 'input', 'button', 'select', 'option', 'textarea', 'label',
      'br', 'hr', 'strong', 'em', 'code', 'pre', 'blockquote',
      'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon',
    ],
    ALLOWED_ATTR: [
      'class', 'id', 'style', 'href', 'src', 'alt', 'title',
      'data-*', 'aria-*', 'type', 'value', 'placeholder',
      'name', 'target', 'rel', 'width', 'height',
      'colspan', 'rowspan', 'scope',
      'viewBox', 'fill', 'stroke', 'd', 'cx', 'cy', 'r',
    ],
    ALLOW_DATA_ATTR: true,
    ALLOW_ARIA_ATTR: true,
  });
}
