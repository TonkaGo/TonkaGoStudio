// Field type descriptors: the object editor picks the generic widget of
// a class field over the descriptor's editor_kind (ARCHITECTURE.md
// §Erweiterbarkeit). Built-in types fall back to their curated widgets,
// custom types (bundles) render with the declared kind.
import { listFieldTypes, type FieldType } from "../../../api/endpoints";

let cache: Promise<Map<string, FieldType>> | null = null;

export function fieldTypesIndex(): Promise<Map<string, FieldType>> {
  if (!cache) {
    cache = listFieldTypes()
      .then((types) => new Map(types.map((type) => [type.name, type])))
      .catch(() => new Map<string, FieldType>());
  }
  return cache;
}

// editorKindOf resolves the widget kind: descriptor first, then the
// built-in fallback, then text (unknown custom types without metadata).
export async function editorKindOf(fieldType: string): Promise<string> {
  const index = await fieldTypesIndex();
  return index.get(fieldType)?.editor_kind || builtinKindOf(fieldType);
}

// builtinKindOf maps the curated field types onto widget kinds without
// a descriptor round-trip (first paint, offline registry).
export function builtinKindOf(fieldType: string): string {
  switch (fieldType) {
    case "country":
      return "country";
    case "countries":
      return "countries";
    case "relation":
    case "relations":
    case "asset":
    case "assets":
      return "reference";
    case "textarea":
    case "wysiwyg":
      return "textarea";
    case "checkbox":
    case "newsletteractive":
    case "newsletterconfirmed":
      return "checkbox";
    case "select":
      return "select";
    case "date":
    case "datetime":
    case "time":
      return "date";
    case "number":
      return "number";
    case "fieldcollection":
      return "collection";
    case "password":
      return "password";
    case "slider":
      return "slider";
    case "color":
      return "color";
    case "link":
      return "link";
    case "language":
      return "language";
    case "languages":
      return "languages";
    case "daterange":
      return "daterange";
    case "quantityvalue":
      return "quantityvalue";
    default:
      return "text";
  }
}
