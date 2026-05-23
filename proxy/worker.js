export default {
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return Response.json({ ok: false, error: { code: '405', message: 'Method not allowed' } }, { status: 405 });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: { code: '400', message: 'Invalid JSON' } }, { status: 400 });
    }

    const { html, selector, elementInfo, instruction } = body;
    if (!html || !selector || !elementInfo || !instruction) {
      return Response.json({ ok: false, error: { code: '400', message: 'Missing required fields' } }, { status: 400 });
    }

    const provider = request.headers.get('X-AI-Provider') || 'claude';
    const truncationMarker = '<!-- ...truncated... -->';
    const truncated = html.length > 8000
      ? truncateHTML(html, selector)
      : html;

    const systemPrompt = `You are an HTML editing assistant. You receive HTML source, a CSS selector for the target element, and a natural language editing instruction.

Rules:
1. Return ONLY the modified outerHTML of the target element. Do NOT return the entire document.
2. Do NOT wrap the output in markdown code blocks or \`\`\`html.
3. Preserve all existing attributes UNLESS the instruction explicitly asks to change them.
4. Preserve the tag name UNLESS the instruction explicitly asks to change it.
5. If you see '${truncationMarker}', only use classes/IDs visible in the preserved context UNLESS the user explicitly names a new class/ID.
6. If the instruction cannot be safely applied, return: ERROR: <reason>
7. Do not add any explanations.`;

    const userMessage = `HTML source:
${truncated}

Target element selector: ${selector}
Current outerHTML: ${elementInfo.currentHtml}

Instruction: ${instruction}

Return ONLY the modified outerHTML of the target element.`;

    try {
      let result;

      if (provider === 'claude') {
        result = await callClaude(env, systemPrompt, userMessage);
      } else if (provider === 'codex') {
        result = await callCodex(env, systemPrompt, userMessage);
      } else {
        return Response.json({ ok: false, error: { code: '400', message: `Unknown provider: ${provider}` } }, { status: 400 });
      }

      if (result) {
        return Response.json({ ok: true, data: result });
      }
      return Response.json({ ok: false, error: { code: '500', message: 'AI returned empty response' } }, { status: 500 });
    } catch (err) {
      return Response.json({
        ok: false,
        error: { code: 'AI_ERROR', message: err instanceof Error ? err.message : 'AI service error' }
      }, { status: 502 });
    }
  },
};

async function callClaude(env, systemPrompt, userMessage) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.CLAUDE_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Claude API error: ${res.status} ${err}`);
  }

  const data = await res.json();
  const text = data.content?.[0]?.text || '';
  return extractHTML(text);
}

async function callCodex(env, systemPrompt, userMessage) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-5.3-codex',
      max_tokens: 4096,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Codex API error: ${res.status} ${err}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || '';
  return extractHTML(text);
}

function extractHTML(text) {
  if (!text) return '';

  // Try to extract from markdown code blocks
  const mdMatch = text.match(/```html?\n?([\s\S]*?)```/);
  if (mdMatch) return mdMatch[1].trim();

  // If starts with <, it's likely raw HTML
  if (text.trim().startsWith('<')) return text.trim();

  return text.trim();
}

function truncateHTML(html, selector) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const target = doc.querySelector(selector);
  if (!target) return html.substring(0, 8000);

  // Walk up 3 levels, collecting opening tags
  const ancestors = [];
  let current = target.parentElement;
  let level = 0;
  while (current && current !== doc.body && level < 3) {
    const clone = current.cloneNode(false);
    ancestors.unshift(clone.outerHTML.replace('></', '>'));
    current = current.parentElement;
    level++;
  }

  const prefix = ancestors.length > 0
    ? '<!DOCTYPE html>\n<html>\n<body>\n' + ancestors.join('\n') + '\n<!-- ...truncated... -->\n'
    : '<!-- ...truncated... -->\n';

  return prefix + target.outerHTML + '\n</body>\n</html>';
}
