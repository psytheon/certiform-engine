import type { TextBox } from "./layout";

export type MeasureFn = (text: string, size: number) => number;

export type FitTextResult = {
  size: number;
  lines: string[];
};

const SIZE_STEP = 0.5;
const ELLIPSIS = "\u2026";
const LINE_HEIGHT_RATIO = 1.22;
const MAX_SANITIZED_LENGTH = 120;

/**
 * Turkish locale-aware uppercase conversion ("i" -> "İ", "ı" -> "I").
 */
export function trUpper(s: string): string {
  return s.toLocaleUpperCase("tr-TR");
}

/**
 * Turkish locale-aware lowercase conversion ("İ" -> "i", "I" -> "ı").
 */
export function trLower(s: string): string {
  return s.toLocaleLowerCase("tr-TR");
}

/**
 * Strips control characters, collapses whitespace, trims, and caps at 120 chars.
 */
export function sanitizeForPdf(s: string): string {
  // Turn line breaks / tabs into spaces first so adjacent tokens do not merge.
  const replacedBreaks = s.replace(/[\r\n\t\v\f]+/g, " ");
  // Remove C0, DEL, C1 control characters and invisible bidi/zero-width marks.
  const stripped = replacedBreaks.replace(
    /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g,
    ""
  );
  const collapsed = stripped.replace(/\s+/g, " ").trim();
  if (collapsed.length <= MAX_SANITIZED_LENGTH) {
    return collapsed;
  }
  return collapsed.slice(0, MAX_SANITIZED_LENGTH).trimEnd();
}

/**
 * Generates candidate font sizes from maxPt down to minPt in 0.5pt steps,
 * always including minPt as the final candidate.
 */
function buildSizeSteps(maxPt: number, minPt: number): number[] {
  const steps: number[] = [];
  const safeMin = Math.max(0.5, Math.min(minPt, maxPt));
  const safeMax = Math.max(safeMin, maxPt);

  // Use integer arithmetic in half-point units to avoid floating-point drift.
  let current = safeMax;
  while (current > safeMin + 1e-6) {
    steps.push(Math.round(current * 1000) / 1000);
    current -= SIZE_STEP;
  }
  const roundedMin = Math.round(safeMin * 1000) / 1000;
  if (steps.length === 0 || Math.abs(steps[steps.length - 1] - roundedMin) > 1e-6) {
    steps.push(roundedMin);
  }
  return steps;
}

/**
 * Greedy word wrap at a fixed font size. Returns null if any single word exceeds maxWidth.
 */
function tryWordWrap(
  words: string[],
  size: number,
  maxWidth: number,
  measure: MeasureFn
): string[] | null {
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (measure(word, size) > maxWidth) {
      return null;
    }
    if (current.length === 0) {
      current = word;
    } else {
      const candidate = `${current} ${word}`;
      if (measure(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

/**
 * Truncates a single line with an ellipsis so its measured width fits within maxWidth.
 */
function truncateWithEllipsis(
  line: string,
  size: number,
  maxWidth: number,
  measure: MeasureFn
): string {
  const trimmed = line.trim();
  if (measure(trimmed, size) <= maxWidth) {
    return trimmed;
  }
  if (measure(ELLIPSIS, size) > maxWidth) {
    return ELLIPSIS;
  }

  // Binary search for the longest prefix + ellipsis that fits within maxWidth.
  const chars = Array.from(trimmed);
  let low = 0;
  let high = chars.length;

  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const prefix = chars.slice(0, mid).join("").trimEnd();
    const candidate = `${prefix}${ELLIPSIS}`;
    if (measure(candidate, size) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const bestPrefix = chars.slice(0, low).join("").trimEnd();
  return `${bestPrefix}${ELLIPSIS}`;
}

/**
 * Splits text greedily into at most maxLines lines at minPt, truncating the
 * final line with an ellipsis when content still overflows.
 */
function wrapAndEllipsize(
  text: string,
  maxLines: number,
  size: number,
  maxWidth: number,
  measure: MeasureFn
): string[] {
  if (maxLines <= 1) {
    return [truncateWithEllipsis(text, size, maxWidth, measure)];
  }

  const words = text.split(" ").filter((w) => w.length > 0);
  const lines: string[] = [];
  let idx = 0;

  // Fill lines 0 .. maxLines - 2 cleanly.
  while (lines.length < maxLines - 1 && idx < words.length) {
    const firstWord = words[idx];
    if (measure(firstWord, size) > maxWidth) {
      // Single token wider than box: slice characters that fit on this line.
      const chars = Array.from(firstWord);
      let take = 1;
      while (take < chars.length && measure(chars.slice(0, take + 1).join(""), size) <= maxWidth) {
        take += 1;
      }
      lines.push(chars.slice(0, take).join(""));
      const remainder = chars.slice(take).join("");
      if (remainder.length > 0) {
        words[idx] = remainder;
      } else {
        idx += 1;
      }
      continue;
    }

    let line = firstWord;
    idx += 1;
    while (idx < words.length) {
      const candidate = `${line} ${words[idx]}`;
      if (measure(candidate, size) <= maxWidth) {
        line = candidate;
        idx += 1;
      } else {
        break;
      }
    }
    lines.push(line);
  }

  // Remaining words go onto the final line with ellipsis truncation if needed.
  if (idx < words.length) {
    const rest = words.slice(idx).join(" ");
    lines.push(truncateWithEllipsis(rest, size, maxWidth, measure));
  }

  return lines;
}

/**
 * Fits text inside a normalized TextBox on a page of (pageW x pageH) points.
 *
 * Strategy:
 * 1. Try single line from scaled `box.size` down to scaled `box.minSize` in 0.5pt steps.
 * 2. If still too wide and `box.maxLines > 1`, word-wrap into <= `maxLines` lines,
 *    trying sizes from scaled `box.size` down to scaled `box.minSize` in 0.5pt steps.
 * 3. Last resort at `minSize`: wrap into <= `maxLines` and ellipsis-truncate.
 */
export function fitText(
  text: string,
  box: TextBox,
  pageW: number,
  pageH: number,
  measure: MeasureFn
): FitTextResult {
  const scale = pageH / 1000;
  const maxPt = box.size * scale;
  const minPt = Math.min(box.minSize * scale, maxPt);
  const maxWidth = box.w * pageW;
  const maxHeight = box.h * pageH;

  const cleaned = text.replace(/\s+/g, " ").trim();
  const transformed = box.uppercase ? trUpper(cleaned) : cleaned;

  if (transformed.length === 0) {
    return { size: Math.round(maxPt * 1000) / 1000, lines: [] };
  }

  const sizeSteps = buildSizeSteps(maxPt, minPt);

  // Step 1: Try single line shrinking from maxPt down to minPt in 0.5pt steps.
  for (const size of sizeSteps) {
    if (measure(transformed, size) <= maxWidth) {
      return { size, lines: [transformed] };
    }
  }

  // Step 2: Word-wrap into <= maxLines lines when allowed.
  if (box.maxLines > 1) {
    const words = transformed.split(" ").filter((w) => w.length > 0);
    let bestWidthOnly: FitTextResult | null = null;

    for (const size of sizeSteps) {
      const wrapped = tryWordWrap(words, size, maxWidth, measure);
      if (wrapped && wrapped.length <= box.maxLines) {
        if (!bestWidthOnly) {
          bestWidthOnly = { size, lines: wrapped };
        }
        const totalHeight =
          wrapped.length === 1
            ? size
            : size * (1 + (wrapped.length - 1) * LINE_HEIGHT_RATIO);
        if (totalHeight <= maxHeight) {
          return { size, lines: wrapped };
        }
      }
    }

    if (bestWidthOnly) {
      return bestWidthOnly;
    }
  }

  // Step 3: Last resort — truncate with ellipsis at minPt.
  const finalSize = sizeSteps[sizeSteps.length - 1];
  const lines = wrapAndEllipsize(
    transformed,
    box.maxLines,
    finalSize,
    maxWidth,
    measure
  );
  return { size: finalSize, lines };
}
