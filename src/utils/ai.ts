import { diffChars } from 'diff';
import type { DiffResult } from '../types';

export function computeDiff(oldHtml: string, newHtml: string): DiffResult {
  const changes = diffChars(oldHtml, newHtml);

  const attributeWarnings = detectAttributeChanges(oldHtml, newHtml);

  return {
    oldHtml,
    newHtml,
    attributeWarnings,
  };
}

function detectAttributeChanges(
  oldOuter: string,
  newOuter: string
): string[] {
  const warnings: string[] = [];

  const oldDoc = new DOMParser().parseFromString(oldOuter, 'text/html');
  const newDoc = new DOMParser().parseFromString(newOuter, 'text/html');

  const oldEl = oldDoc.body.firstElementChild;
  const newEl = newDoc.body.firstElementChild;

  if (!oldEl || !newEl) return warnings;

  const oldAttrs = new Map<string, string>();
  const newAttrs = new Map<string, string>();

  for (const attr of oldEl.attributes) {
    oldAttrs.set(attr.name, attr.value);
  }
  for (const attr of newEl.attributes) {
    newAttrs.set(attr.name, attr.value);
  }

  // Check for removed attributes
  for (const [name, value] of oldAttrs) {
    if (!newAttrs.has(name)) {
      warnings.push(`属性 "${name}" 被删除 (原值: "${value}")`);
    }
  }

  // Check for added attributes
  for (const [name, value] of newAttrs) {
    if (!oldAttrs.has(name)) {
      warnings.push(`属性 "${name}" 新增 (值: "${value}")`);
    }
  }

  // Check for changed attributes
  for (const [name, value] of newAttrs) {
    if (oldAttrs.has(name) && oldAttrs.get(name) !== value) {
      warnings.push(
        `属性 "${name}" 变更: "${oldAttrs.get(name)}" → "${value}"`
      );
    }
  }

  return warnings;
}

export function validateAIResponse(
  response: string,
  originalTagName: string
): { valid: boolean; outerHTML: string; error?: string } {
  const trimmed = response.trim();

  if (trimmed.startsWith('ERROR:')) {
    return { valid: false, outerHTML: '', error: trimmed.substring(6).trim() };
  }

  if (!trimmed.startsWith('<')) {
    return {
      valid: false,
      outerHTML: trimmed,
      error: 'AI 返回的不是 HTML 格式',
    };
  }

  // Validate with DOMParser
  try {
    const doc = new DOMParser().parseFromString(trimmed, 'text/html');
    const root = doc.body.firstElementChild;

    if (!root) {
      return {
        valid: false,
        outerHTML: trimmed,
        error: 'AI 返回内容解析失败',
      };
    }

    // Check single root element
    if (doc.body.children.length > 1) {
      return {
        valid: false,
        outerHTML: trimmed,
        error: 'AI 返回了多个根元素',
      };
    }

    // Check tag preservation (unless instruction asked to change it)
    // We can't know the instruction here, so just warn
    if (
      root.tagName.toLowerCase() !== originalTagName.toLowerCase()
    ) {
      return {
        valid: true,
        outerHTML: root.outerHTML,
        error: undefined,
      };
    }

    return { valid: true, outerHTML: root.outerHTML };
  } catch {
    return {
      valid: false,
      outerHTML: trimmed,
      error: 'HTML 解析异常',
    };
  }
}

export function applyChange(
  html: string,
  selector: string,
  nthIndex: number,
  newOuterHTML: string
): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = doc.querySelectorAll(selector);

  if (nodes.length === 0) return null;

  const target = nodes[Math.min(nthIndex, nodes.length - 1)];

  // Create a temporary element to parse the new outerHTML
  const temp = new DOMParser().parseFromString(newOuterHTML, 'text/html');
  const replacement = temp.body.firstElementChild;
  if (!replacement) return null;

  // Import and replace
  const imported = doc.importNode(replacement, true);
  target.replaceWith(imported);

  // Serialize back
  const doctype = html.trimStart().startsWith('<!DOCTYPE')
    ? '<!DOCTYPE html>\n'
    : '';
  return doctype + doc.documentElement.outerHTML;
}
