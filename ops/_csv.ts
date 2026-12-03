export type CsvValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly string[];

const FORMULA_TRIGGER_RE = /^[\t\r ]*[=+\-@]/;

/**
 * Neutralizes spreadsheet formula injection (CSV / DDE injection) by prefixing
 * a single quote to values starting with =, +, -, @ (including after leading tabs/spaces/CR).
 */
export function neutralizeFormula(value: string): string {
  if (value.length === 0) {
    return value;
  }
  if (
    FORMULA_TRIGGER_RE.test(value) ||
    value.startsWith("\t") ||
    value.startsWith("\r")
  ) {
    return `'${value}`;
  }
  return value;
}

/**
 * Formats a single CSV cell value with formula-injection neutralization and RFC-4180 quoting.
 */
export function escapeCsvCell(value: CsvValue, delimiter: string = ";"): string {
  let raw: string;
  if (value === null || value === undefined) {
    raw = "";
  } else if (Array.isArray(value)) {
    raw = value.join(", ");
  } else if (typeof value === "boolean") {
    raw = value ? "Evet" : "Hayır";
  } else {
    raw = String(value);
  }

  const safe = neutralizeFormula(raw);

  const needsQuoting =
    safe.includes(delimiter) ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r");

  if (!needsQuoting) {
    return safe;
  }

  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Serializes headers and rows into a UTF-8 with BOM CSV string suitable for Turkish Excel.
 */
export function buildCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<CsvValue>>,
  delimiter: string = ";"
): string {
  const headerLine = headers
    .map((h) => escapeCsvCell(h, delimiter))
    .join(delimiter);
  const dataLines = rows.map((row) =>
    row.map((cell) => escapeCsvCell(cell, delimiter)).join(delimiter)
  );
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}\r\n`;
}
