import { useEffect, useRef } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLine, Decoration } from '@codemirror/view';
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import { html } from '@codemirror/lang-html';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';

interface Props {
  value: string;
  onChange: (value: string) => void;
  highlightLine: number | null;
}

const setHighlight = StateEffect.define<number | null>();

const highlightField = StateField.define<Decoration.Set>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const e of tr.effects) {
      if (e.is(setHighlight)) {
        if (e.value === null) return Decoration.none;
        const line = tr.state.doc.line(e.value);
        return Decoration.set([
          Decoration.line({
            class: 'cm-highlight-line',
            attributes: { 'data-highlight': 'true' },
          }).range(line.from),
        ]);
      }
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export default function EditorPanel({ value, onChange, highlightLine }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const suppressRef = useRef(false);

  // Init editor
  useEffect(() => {
    if (!containerRef.current) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          html(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          highlightField,
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressRef.current) {
              onChange(view.state.doc.toString());
            }
          }),
        ],
      }),
      parent: containerRef.current,
    });

    viewRef.current = view;
    return () => view.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      suppressRef.current = true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
      suppressRef.current = false;
    }
  }, [value]);

  // Scroll to and highlight the target line
  useEffect(() => {
    const view = viewRef.current;
    if (!view || highlightLine === null || highlightLine < 1) return;

    const doc = view.state.doc;
    if (highlightLine > doc.lines) return;

    const line = doc.line(highlightLine);
    view.dispatch({
      effects: setHighlight.of(highlightLine),
      selection: { anchor: line.from },
      scrollIntoView: true,
    });
  }, [highlightLine]);

  return (
    <div className="editor-panel">
      <div className="panel-header">Source</div>
      <div ref={containerRef} className="codemirror-container" />
    </div>
  );
}
