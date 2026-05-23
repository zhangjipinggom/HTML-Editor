const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8787;
const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY || '';
const CLAUDE_BASE_URL = process.env.CLAUDE_BASE_URL || 'https://api.deepseek.com/anthropic';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';

let currentRoot = null;   // parent of file's dir — URL namespace root
let currentFile = null;
let currentFileDir = null; // file's own directory — starting point for upward searches

const SELECTION_SCRIPT = `
<script>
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
      + 'background:' + color.replace(')',',') + opacity + ')'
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
</script>`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json',
};

function serveFile(filePath, res, injectScript) {
  try {
    const data = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || 'application/octet-stream';

    let content = data;
    if (injectScript && (ext === '.html' || ext === '.htm')) {
      let html = data.toString('utf-8');
      html = html.replace('</body>', SELECTION_SCRIPT + '\n</body>');
      content = Buffer.from(html, 'utf-8');
    }

    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': content.length });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.writeHead(404);
      res.end('Not found');
    } else {
      res.writeHead(500);
      res.end('Server error');
    }
  }
}

// ===== AI Proxy =====
function extractHTML(text) {
  if (!text) return '';
  const mdMatch = text.match(/```html?\n?([\s\S]*?)```/);
  if (mdMatch) return mdMatch[1].trim();
  if (text.trim().startsWith('<')) return text.trim();
  return text.trim();
}

function truncateHTML(html) {
  if (html.length <= 8000) return html;
  const headEnd = html.indexOf('</head>');
  if (headEnd > 0 && headEnd < 4000) {
    const head = html.substring(0, headEnd + 7);
    const bodyStart = html.indexOf('<body');
    const rest = html.substring(bodyStart > 0 ? bodyStart : headEnd + 7);
    return head + '\n<!-- ...truncated... -->\n' + rest.substring(0, 7000 - head.length);
  }
  return html.substring(0, 8000) + '\n<!-- ...truncated... -->';
}

async function callClaude(systemPrompt, userMessage) {
  const url = `${CLAUDE_BASE_URL}/v1/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': CLAUDE_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'deepseek-v4-pro',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    }),
  });
  if (!res.ok) { const err = await res.text(); throw new Error(`Claude API error: ${res.status} ${err}`); }
  const data = await res.json();
  const textBlock = (data.content || []).find(c => c.type === 'text');
  return extractHTML(textBlock?.text || '');
}

async function callCodex(systemPrompt, userMessage) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${OPENAI_API_KEY}` },
    body: JSON.stringify({ model: 'gpt-5.3-codex', max_tokens: 4096, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }] }),
  });
  if (!res.ok) { const err = await res.text(); throw new Error(`Codex API error: ${res.status} ${err}`); }
  const data = await res.json();
  return extractHTML(data.choices?.[0]?.message?.content || '');
}

// ===== Server =====
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // CORS for API routes
  if (url.pathname.startsWith('/api/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-AI-Provider');
  }

  // OPTIONS
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // POST /api/set-dir — set the file serving directory
  if (req.method === 'POST' && url.pathname === '/api/set-dir') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { filePath } = JSON.parse(Buffer.concat(chunks).toString());
    if (filePath && fs.existsSync(filePath)) {
      currentFile = filePath;
      currentFileDir = path.dirname(filePath);
      // Root = parent of file's dir, so ../ references resolve in URL space.
      // e.g. file at .../symbolic/mupad_ref/file.html → root = .../symbolic
      // File served at /mupad_ref/file.html, ../images/foo.png → /images/foo.png → root/images/foo.png
      currentRoot = path.dirname(currentFileDir);
      const relPath = path.relative(currentRoot, filePath).replace(/\\/g, '/');
      console.log('Serving root:', currentRoot);
      console.log('Preview file:', currentFile, '→ /' + relPath);
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, root: currentRoot, file: currentFile, relPath }));
    } else {
      res.writeHead(400);
      res.end(JSON.stringify({ ok: false, error: 'File not found' }));
    }
    return;
  }

  // POST /api/ai — AI proxy
  if (req.method === 'POST' && url.pathname === '/api/ai') {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      const { html, selector, elementInfo, instruction } = body;
      if (!html || !selector || !elementInfo || !instruction) {
        res.writeHead(400);
        res.end(JSON.stringify({ ok: false, error: { code: '400', message: 'Missing required fields' } }));
        return;
      }
      const provider = req.headers['x-ai-provider'] || 'claude';
      const truncationMarker = '<!-- ...truncated... -->';
      const truncated = truncateHTML(html);

      const systemPrompt = `You are an HTML editing assistant. You receive HTML source, a CSS selector for the target element, and a natural language editing instruction.

Rules:
1. Return ONLY the modified outerHTML of the target element. Do NOT return the entire document.
2. Do NOT wrap the output in markdown code blocks or \`\`\`html.
3. Preserve all existing attributes UNLESS the instruction explicitly asks to change them.
4. Preserve the tag name UNLESS the instruction explicitly asks to change it.
5. If you see '${truncationMarker}', only use classes/IDs visible in the preserved context UNLESS the user explicitly names a new class/ID.
6. If the instruction cannot be safely applied, return: ERROR: <reason>
7. Do not add any explanations.`;

      const userMessage = `HTML source:\n${truncated}\n\nTarget element selector: ${selector}\nCurrent outerHTML: ${elementInfo.currentHtml}\n\nInstruction: ${instruction}\n\nReturn ONLY the modified outerHTML of the target element.`;

      const result = provider === 'claude'
        ? await callClaude(systemPrompt, userMessage)
        : await callCodex(systemPrompt, userMessage);

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, data: result || '' }));
    } catch (err) {
      console.error('Proxy error:', err);
      res.writeHead(502);
      res.end(JSON.stringify({ ok: false, error: { code: 'AI_ERROR', message: err instanceof Error ? err.message : 'AI service error' } }));
    }
    return;
  }

  // GET /* — serve static files with upward search from the file's directory
  if (currentRoot && currentFileDir) {
    const rawPath = url.pathname;
    const safePath = path.normalize(rawPath).replace(/^\\+|^\/+/, '');

    // Reject absolute paths (drive letters, UNC) to prevent escaping the search scope
    if (path.isAbsolute(safePath)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    // Search upward: start at the file's own directory, then go up to 5 parent levels.
    // This handles ../, ../../, ../../../ etc. without needing a fixed root.
    let foundPath = null;
    let searchDir = currentFileDir;
    for (let i = 0; i < 6; i++) {
      const candidate = path.resolve(searchDir, safePath);
      if (fs.existsSync(candidate)) {
        foundPath = candidate;
        break;
      }
      const parent = path.dirname(searchDir);
      if (parent === searchDir) break; // reached filesystem root (e.g. D:\)
      searchDir = parent;
    }

    if (!foundPath) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    // For HTML files in the served directory, inject selection script too
    const ext = path.extname(foundPath).toLowerCase();
    serveFile(foundPath, res, ext === '.html' || ext === '.htm');
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Proxy running on http://localhost:${PORT}`);
  console.log(`  AI endpoint:   POST /api/ai`);
  console.log(`  Set dir:       POST /api/set-dir`);
  console.log(`  Static files:  GET  /* (from parent of file's directory)`);
  if (!CLAUDE_API_KEY && !OPENAI_API_KEY) {
    console.log('WARNING: No API keys found. Set CLAUDE_API_KEY env var.');
  }
});
