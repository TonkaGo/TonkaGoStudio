// What an editor of a field in the preview gets from the layout editor.
export interface EditableContext {
  doc: Document;
  marker: HTMLElement;
  name: string;
  value: string;
  patch: (data: Record<string, unknown>) => void;
}
