import { useState, useCallback, useRef, useMemo } from 'react';
import type { SelectedElement, HistoryState } from './types';
import EditorPanel from './components/EditorPanel';
import PreviewPanel from './components/PreviewPanel';
import AIPanel from './components/AIPanel';
import Toolbar from './components/Toolbar';
import './App.css';

const DEFAULT_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>Example</title>
  <style>
    body { font-family: sans-serif; max-width: 600px; margin: 2rem auto; padding: 0 1rem; }
    h1 { color: #1a1a2e; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 1.5rem; margin: 1rem 0; }
    .card h2 { margin-top: 0; color: #334155; }
    button { background: #3b82f6; color: white; border: none; padding: .5rem 1rem; border-radius: 4px; cursor: pointer; }
    button:hover { background: #2563eb; }
  </style>
</head>
<body>
  <h1>Hello World</h1>
  <p>点击 Open 打开 HTML 文件，填入文件所在目录路径，即可正常渲染图片和样式。</p>
  <div class="card">
    <h2>Card Title</h2>
    <p>点击这段文字试试</p>
    <button>按钮</button>
  </div>
</body>
</html>`;

type LayoutMode = 'split' | 'code' | 'preview';

export default function App() {
  const [html, setHtml] = useState(DEFAULT_HTML);
  const [selectedElement, setSelectedElement] = useState<SelectedElement | null>(null);
  const [layout, setLayout] = useState<LayoutMode>('split');
  const [proxyUrl, setProxyUrl] = useState('http://localhost:8787/api/ai');
  const [history, setHistory] = useState<HistoryState>({ past: [], future: [] });
  const historyRef = useRef<HistoryState>({ past: [], future: [] });
  const [fileName, setFileName] = useState<string | null>(null);
  const [resourceDir, setResourceDir] = useState('');

  // Full file path for proxy serving: resourceDir + fileName
  const filePath = useMemo(() => {
    if (!resourceDir || !fileName) return null;
    const sep = resourceDir.endsWith('/') || resourceDir.endsWith('\\') ? '' : '\\';
    return resourceDir + sep + fileName;
  }, [resourceDir, fileName]);

  const pushHistory = useCallback((newHtml: string) => {
    setHistory((prev) => {
      const next = {
        past: [...prev.past, html].slice(-50),
        future: [],
      };
      historyRef.current = next;
      return next;
    });
  }, [html]);

  const handleChange = useCallback((newHtml: string) => {
    setHistory((prev) => {
      const next = {
        past: [...prev.past, html].slice(-50),
        future: [],
      };
      historyRef.current = next;
      return next;
    });
    setHtml(newHtml);
  }, [html]);

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const prev = h.past[h.past.length - 1];
    const next = {
      past: h.past.slice(0, -1),
      future: [html, ...h.future],
    };
    historyRef.current = next;
    setHistory(next);
    setHtml(prev);
  }, [html]);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const next = h.future[0];
    const nextState = {
      past: [...h.past, html],
      future: h.future.slice(1),
    };
    historyRef.current = nextState;
    setHistory(nextState);
    setHtml(next);
  }, [html]);

  const handleApply = useCallback((newHtml: string) => {
    pushHistory(newHtml);
    setHtml(newHtml);
  }, [pushHistory]);

  const handleOpenFile = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.html,.htm';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      setFileName(file.name);
      // Auto-guess directory: if user hasn't set dir, leave it for them to fill
      const reader = new FileReader();
      reader.onload = () => {
        setHtml(reader.result as string);
        setHistory({ past: [], future: [] });
        setSelectedElement(null);
      };
      reader.readAsText(file);
    };
    input.click();
  }, []);

  const handleSaveFile = useCallback(() => {
    const name = fileName || 'index.html';
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }, [html, fileName]);

  return (
    <div className="app">
      <Toolbar
        proxyUrl={proxyUrl}
        onProxyUrlChange={setProxyUrl}
        layout={layout}
        onLayoutChange={setLayout}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenFile={handleOpenFile}
        onSaveFile={handleSaveFile}
        resourceDir={resourceDir}
        onResourceDirChange={setResourceDir}
      />

      <div className={`main-content layout-${layout}`}>
        {(layout === 'split' || layout === 'code') && (
          <div className="editor-column">
            <EditorPanel
              value={html}
              onChange={handleChange}
              highlightLine={selectedElement?.sourceLine || null}
            />
          </div>
        )}

        {(layout === 'split' || layout === 'preview') && (
          <div className="preview-column">
            <PreviewPanel
              html={html}
              selectedElement={selectedElement}
              onSelect={setSelectedElement}
              filePath={filePath}
              proxyUrl={proxyUrl}
            />
          </div>
        )}
      </div>

      <AIPanel
        html={html}
        selectedElement={selectedElement}
        proxyUrl={proxyUrl}
        onApply={handleApply}
      />
    </div>
  );
}
