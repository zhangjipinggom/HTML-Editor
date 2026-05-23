export interface SelectedElement {
  selector: string;
  tagName: string;
  currentHtml: string;
  attributes: { name: string; value: string }[];
  sourceLine: number | null;
}

export interface AIPayload {
  html: string;
  selector: string;
  elementInfo: {
    tagName: string;
    currentHtml: string;
    attributes: { name: string; value: string }[];
  };
  instruction: string;
}

export interface ProxyResponse {
  ok: boolean;
  data?: string;
  error?: { code: string; message: string };
}

export type AIState = 'idle' | 'loading' | 'diff' | 'error';

export interface DiffResult {
  oldHtml: string;
  newHtml: string;
  attributeWarnings: string[];
}

export interface HistoryState {
  past: string[];
  future: string[];
}
