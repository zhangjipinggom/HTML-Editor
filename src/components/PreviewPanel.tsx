import { useEffect, useRef, useCallback } from 'react';
import { sanitizeHTML } from '../utils/sanitize';
import { findSourceLine } from '../utils/selector';
import type { SelectedElement } from '../types';

interface Props {
  html: string;
  selectedElement: SelectedElement | null;
  onSelect: (el: SelectedElement) => void;
  filePath: string | null;
  proxyUrl: string;
}

const SELECTION_JS = `
(function() {
  var overlay = null;
  var currentEl = null;

  function removeOverlay() {
    if (overlay) { overlay.remove(); overlay = null; }
  }

  function showOverlay(el, color, opacity) {
    removeOverlay();
    var rect = el.getBoundingClientRect();
    var div = document.createElement('div');
    div.style.cssText = 'position:fixed;pointer-events:none;z-index:99999;'
      + 'top:' + rect.top + 'px;left:' + rect.left + 'px;'
      + 'width:' + rect.width + 'px;height:' + rect.height + 'px;'
      + 'outline:2px solid ' + color + ';outline-offset:1px;'
      + 'background:' + color.replace(')', ',') + opacity + ')'
      + ';transition:all 0.1s;';
    document.body.appendChild(div);
    overlay = div;
  }

  function computeSelector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    var tag = el.tagName.toLowerCase();
    if (el.classList.length > 0) {
      var cls = '.' + Array.from(el.classList).map(function(c) { return CSS.escape(c); }).join('.');
      try { if (document.querySelectorAll(tag + cls).length === 1) return tag + cls; } catch(e) {}
    }
    var path = [];
    var cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      var p = cur.parentElement;
      if (!p) break;
      var tn = cur.tagName.toLowerCase();
      var cl = cur.classList.length
        ? '.' + Array.from(cur.classList).map(function(c){return CSS.escape(c);}).join('.')
        : '';
      var sibs = Array.from(p.children).filter(function(s){return s.tagName === cur.tagName;});
      var n = sibs.indexOf(cur) + 1;
      path.unshift(sibs.length === 1 ? tn + cl : tn + cl + ':nth-of-type(' + n + ')');
      cur = p;
    }
    return path.join(' > ') || tag;
  }

  document.addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    removeOverlay();
    currentEl = e.target;
    showOverlay(currentEl, '#00c2ff', '0.12');
    var sel = computeSelector(currentEl);
    var attrs = [];
    for (var i = 0; i < currentEl.attributes.length; i++) {
      attrs.push({ name: currentEl.attributes[i].name, value: currentEl.attributes[i].value });
    }
    window.parent.postMessage({
      type: 'element-select',
      selector: sel,
      tagName: currentEl.tagName.toLowerCase(),
      currentHtml: currentEl.outerHTML.substring(0, 500),
      attributes: attrs,
    }, '*');
  }, true);

  document.addEventListener('mouseover', function(e) {
    if (e.target !== currentEl) {
      showOverlay(e.target, '#94a3b8', '0');
      setTimeout(function() {
        if (e.target !== currentEl && overlay) { overlay.remove(); overlay = null; }
      }, 600);
    }
  }, true);
})();
`;

export default function PreviewPanel({ html, selectedElement, onSelect, filePath, proxyUrl }: Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const blobUrlRef = useRef<string | null>(null);
  const htmlRef = useRef(html);
  htmlRef.current = html;

  const proxyBase = proxyUrl.replace('/api/ai', '');

  // File mode: tell proxy where to search for resources
  useEffect(() => {
    if (!filePath) return;
    fetch(`${proxyBase}/api/set-dir`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath }),
    }).then(res => res.json()).then(data => {
      if (!data.ok) console.error('set-dir failed:', data.error);
    }).catch(err => {
      console.error('Failed to set dir:', err);
    });
  }, [filePath, proxyBase]);

  // Always use Blob URL so edits are reflected in real-time.
  // When a file is opened, inject <base> so resources resolve through the proxy.
  const updateBlobPreview = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
    }

    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (doc.body) {
      doc.body.innerHTML = sanitizeHTML(doc.body.innerHTML);
    }

    // File mode: inject <base> tag so ../images/foo.png etc. resolve via proxy
    if (filePath && doc.head) {
      let base = doc.head.querySelector('base');
      if (!base) {
        base = doc.createElement('base');
        if (doc.head.firstChild) {
          doc.head.insertBefore(base, doc.head.firstChild);
        } else {
          doc.head.appendChild(base);
        }
      }
      base.setAttribute('href', proxyBase + '/');
    }

    const script = doc.createElement('script');
    script.textContent = SELECTION_JS;
    doc.body.appendChild(script);

    const full = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    const blob = new Blob([full], { type: 'text/html' });
    blobUrlRef.current = URL.createObjectURL(blob);

    if (iframeRef.current) {
      iframeRef.current.src = blobUrlRef.current;
    }
  }, [html, filePath, proxyBase]);

  useEffect(() => {
    const timer = setTimeout(updateBlobPreview, 300);
    return () => clearTimeout(timer);
  }, [html, filePath, updateBlobPreview]);

  // Handle postMessage
  useEffect(() => {
    function handleMessage(e: MessageEvent) {
      if (e.source !== iframeRef.current?.contentWindow) return;
      if (!e.data || e.data.type !== 'element-select') return;
      if (!e.data.selector || !e.data.tagName) return;

      const loc = findSourceLine(htmlRef.current, e.data.selector, e.data.currentHtml || '');
      onSelect({
        selector: e.data.selector,
        tagName: e.data.tagName,
        currentHtml: e.data.currentHtml || '',
        attributes: e.data.attributes || [],
        sourceLine: loc?.line || null,
      });
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSelect]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  return (
    <div className="preview-panel">
      <div className="panel-header">
        Preview {filePath ? `— ${filePath.split(/[/\\]/).pop()}` : ''}
        {selectedElement && (
          <span className="selected-badge">
            {selectedElement.tagName}
            <span className="selector-hint">{selectedElement.selector}</span>
          </span>
        )}
      </div>
      <div className="preview-container">
        <iframe
          ref={iframeRef}
          sandbox="allow-scripts"
          title="HTML Preview"
          className="preview-iframe"
        />
      </div>
    </div>
  );
}
