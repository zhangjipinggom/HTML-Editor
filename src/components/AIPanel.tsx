import { useState, useCallback } from 'react';
import { diffChars } from 'diff';
import type { AIState, DiffResult, SelectedElement, AIPayload } from '../types';
import { callAI } from '../utils/proxy';
import { validateAIResponse } from '../utils/ai';

interface Props {
  html: string;
  selectedElement: SelectedElement | null;
  proxyUrl: string;
  onApply: (newHtml: string) => void;
}

export default function AIPanel({ html, selectedElement, proxyUrl, onApply }: Props) {
  const [instruction, setInstruction] = useState('');
  const [aiState, setAiState] = useState<AIState>('idle');
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rawResponse, setRawResponse] = useState<string | null>(null);

  const handleSend = useCallback(async () => {
    if (!selectedElement || !instruction.trim()) return;

    setAiState('loading');
    setErrorMessage(null);
    setDiffResult(null);
    setRawResponse(null);

    const payload: AIPayload = {
      html,
      selector: selectedElement.selector,
      elementInfo: {
        tagName: selectedElement.tagName,
        currentHtml: selectedElement.currentHtml,
        attributes: selectedElement.attributes,
      },
      instruction: instruction.trim(),
    };

    const res = await callAI(payload, proxyUrl);

    if (!res.ok) {
      setAiState('error');
      setErrorMessage(res.error?.message || '未知错误');
      return;
    }

    const responseText = res.data || '';
    setRawResponse(responseText);

    const validation = validateAIResponse(responseText, selectedElement.tagName);

    if (!validation.valid) {
      if (responseText.startsWith('ERROR:')) {
        setErrorMessage(validation.error || 'AI 无法完成此操作');
        setAiState('error');
      } else {
        // Invalid format but not explicit error - show raw response
        setErrorMessage(validation.error || 'AI 返回格式异常');
        setAiState('error');
      }
      return;
    }

    const newOuterHTML = validation.outerHTML;

    // Compute character diff
    const changes = diffChars(
      selectedElement.currentHtml.substring(0, 500),
      newOuterHTML
    );

    let added = '';
    let removed = '';
    for (const c of changes) {
      if (c.added) added += c.value;
      else if (c.removed) removed += c.value;
    }

    // Detect attribute changes
    const oldDoc = new DOMParser().parseFromString(selectedElement.currentHtml, 'text/html');
    const newDoc = new DOMParser().parseFromString(newOuterHTML, 'text/html');
    const oldEl = oldDoc.body.firstElementChild;
    const newEl = newDoc.body.firstElementChild;

    const attributeWarnings: string[] = [];
    if (oldEl && newEl) {
      const oldAttrs = new Map<string, string>();
      const newAttrs = new Map<string, string>();
      for (const attr of oldEl.attributes) oldAttrs.set(attr.name, attr.value);
      for (const attr of newEl.attributes) newAttrs.set(attr.name, attr.value);

      for (const [name, value] of oldAttrs) {
        if (!newAttrs.has(name)) {
          attributeWarnings.push(`属性 "${name}" 被删除 (原值: "${value}")`);
        } else if (newAttrs.get(name) !== value) {
          attributeWarnings.push(`属性 "${name}" 变更: "${value}" → "${newAttrs.get(name)}"`);
        }
      }
      for (const [name, value] of newAttrs) {
        if (!oldAttrs.has(name)) {
          attributeWarnings.push(`属性 "${name}" 新增 (值: "${value}")`);
        }
      }
    }

    setDiffResult({
      oldHtml: selectedElement.currentHtml.substring(0, 500),
      newHtml: newOuterHTML,
      attributeWarnings,
    });
    setAiState('diff');
  }, [html, selectedElement, instruction, proxyUrl]);

  const handleApply = useCallback(() => {
    if (!diffResult || !selectedElement) return;

    const newOuterHTML = diffResult.newHtml;

    // DOM-based replacement
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const nodes = doc.querySelectorAll(selectedElement.selector);

    // Find the right element among matches
    const nthIndex = nodes.length > 1
      ? findNthIndex(doc, selectedElement) || 0
      : 0;

    const target = nodes[Math.min(nthIndex, nodes.length - 1)];

    // Parse new outerHTML and import
    const temp = new DOMParser().parseFromString(newOuterHTML, 'text/html');
    const replacement = temp.body.firstElementChild;
    if (!replacement || !target.parentNode) return;

    target.replaceWith(doc.importNode(replacement, true));

    // Serialize
    const doctype = html.trimStart().startsWith('<!DOCTYPE') ? '<!DOCTYPE html>\n' : '';
    const newHtml = doctype + doc.documentElement.outerHTML;

    onApply(newHtml);
    setDiffResult(null);
    setInstruction('');
    setAiState('idle');
  }, [diffResult, html, selectedElement, onApply]);

  const handleReject = useCallback(() => {
    setDiffResult(null);
    setAiState('idle');
  }, []);

  return (
    <div className="ai-panel">
      <div className="panel-header">AI 编辑</div>

      <div className="ai-input-row">
        <input
          type="text"
          className="ai-input"
          placeholder={
            selectedElement
              ? `描述对 ${selectedElement.tagName} 的修改...`
              : '请先在预览中点击要修改的元素'
          }
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          disabled={!selectedElement || aiState === 'loading'}
        />
        <button
          className="btn btn-primary"
          onClick={handleSend}
          disabled={!selectedElement || !instruction.trim() || aiState === 'loading'}
        >
          {aiState === 'loading' ? '处理中...' : '发送'}
        </button>
      </div>

      {aiState === 'loading' && (
        <div className="ai-status loading">
          <div className="spinner" />
          AI 正在处理修改...
        </div>
      )}

      {aiState === 'error' && errorMessage && (
        <div className="ai-status error">
          <span className="error-icon">!</span>
          <span>{errorMessage}</span>
          {rawResponse && (
            <details className="raw-response">
              <summary>查看原始响应</summary>
              <pre>{rawResponse}</pre>
            </details>
          )}
          <button className="btn btn-small" onClick={() => setAiState('idle')}>
            关闭
          </button>
        </div>
      )}

      {aiState === 'diff' && diffResult && (
        <div className="diff-container">
          {diffResult.attributeWarnings.length > 0 && (
            <div className="attribute-warnings">
              {diffResult.attributeWarnings.map((w, i) => (
                <div key={i} className="warning-item">&#9888; {w}</div>
              ))}
            </div>
          )}

          <div className="diff-panels">
            <div className="diff-side">
              <div className="diff-label">修改前</div>
              <pre className="diff-code old">{diffResult.oldHtml}</pre>
            </div>
            <div className="diff-side">
              <div className="diff-label">修改后</div>
              <pre className="diff-code new">{diffResult.newHtml}</pre>
            </div>
          </div>

          <div className="diff-actions">
            <button className="btn btn-success" onClick={handleApply}>
              Accept
            </button>
            <button className="btn btn-secondary" onClick={handleReject}>
              Reject
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function findNthIndex(doc: Document, selected: SelectedElement): number {
  const nodes = doc.querySelectorAll(selected.selector);
  if (nodes.length <= 1) return 0;

  // Compare attributes to find the best match
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    let matchCount = 0;
    for (const attr of selected.attributes) {
      if (el.getAttribute(attr.name) === attr.value) matchCount++;
    }
    if (matchCount === selected.attributes.length && selected.attributes.length > 0) {
      return i;
    }
  }

  return 0;
}
