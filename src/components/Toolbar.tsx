type LayoutMode = 'split' | 'code' | 'preview';

interface Props {
  proxyUrl: string;
  onProxyUrlChange: (url: string) => void;
  layout: LayoutMode;
  onLayoutChange: (mode: LayoutMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  resourceDir: string;
  onResourceDirChange: (dir: string) => void;
}

export default function Toolbar({
  proxyUrl,
  onProxyUrlChange,
  layout,
  onLayoutChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenFile,
  onSaveFile,
  resourceDir,
  onResourceDirChange,
}: Props) {
  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <span className="toolbar-title">HTML Editor</span>
        <div className="toolbar-group">
          <button className="btn btn-small" onClick={onOpenFile} title="打开 HTML 文件">
            Open
          </button>
          <button className="btn btn-small btn-save" onClick={onSaveFile} title="下载 HTML">
            Save
          </button>
        </div>
        <div className="toolbar-sep" />
        <div className="toolbar-group">
          <button
            className={`btn btn-small ${layout === 'split' ? 'active' : ''}`}
            onClick={() => onLayoutChange('split')}
          >
            Split
          </button>
          <button
            className={`btn btn-small ${layout === 'code' ? 'active' : ''}`}
            onClick={() => onLayoutChange('code')}
          >
            Code
          </button>
          <button
            className={`btn btn-small ${layout === 'preview' ? 'active' : ''}`}
            onClick={() => onLayoutChange('preview')}
          >
            Preview
          </button>
        </div>
        <div className="toolbar-sep" />
        <div className="toolbar-group">
          <button
            className="btn btn-small"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
          >
            Undo
          </button>
          <button
            className="btn btn-small"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
          >
            Redo
          </button>
        </div>
        <div className="toolbar-sep" />
        <label className="dir-label">
          Dir:
          <input
            type="text"
            className="dir-input"
            value={resourceDir}
            onChange={(e) => onResourceDirChange(e.target.value)}
            placeholder="D:\...\mupad_ref"
          />
        </label>
      </div>
      <div className="toolbar-right">
        <label className="proxy-label">
          Proxy:
          <input
            type="text"
            className="proxy-input"
            value={proxyUrl}
            onChange={(e) => onProxyUrlChange(e.target.value)}
            placeholder="http://localhost:8787/api/ai"
          />
        </label>
      </div>
    </div>
  );
}
