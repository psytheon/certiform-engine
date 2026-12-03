import type { EventConfig, Field, ShowIf } from "./schema";

export function isVisible(
  showIf: ShowIf | undefined,
  answers: Record<string, unknown>
): boolean {
  if (!showIf) {
    return true;
  }

  const rawValue = answers[showIf.field];

  if (typeof showIf.equals === "boolean") {
    if (rawValue === true || rawValue === "true") {
      return showIf.equals === true;
    }
    if (rawValue === false || rawValue === "false") {
      return showIf.equals === false;
    }
    return false;
  }

  return rawValue === showIf.equals;
}

export function visibleFields(
  event: EventConfig,
  answers: Record<string, unknown>
): Field[] {
  const fields: Field[] = [];

  for (const section of event.sections) {
    if (!isVisible(section.showIf, answers)) {
      continue;
    }

    for (const field of section.fields) {
      if (isVisible(field.showIf, answers)) {
        fields.push(field);
      }
    }
  }

  return fields;
}
