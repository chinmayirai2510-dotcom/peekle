export interface ParsedIngredients {
  hasIngredientsHeading: boolean;
  textBeforeHeading: string;
  ingredients: string[];
  precautionaryStatements: string[];
}

const PRECAUTIONARY_START_REGEX =
  /^(?:may contain|traces of|possible traces|manufactured (?:in|on)|processed (?:in|on)|produced (?:in|on)|packed (?:in|on)|handled (?:in|on)|shared equipment|shared facility|cross[- ]?contact|made (?:in|on) (?:a |an )?(?:facility|equipment|line)|facility that (?:processes|handles))/i;

const OPEN_TO_CLOSE: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
};

const CLOSE_SET = new Set(Object.values(OPEN_TO_CLOSE));

/**
 * Finds the end index of an "INGREDIENTS" heading when present.
 * Prefers explicit punctuation (e.g. "Ingredients:") or start-of-line headings
 * so phrases like "may contain other ingredients" are not mistaken for the heading.
 */
function findIngredientsHeading(text: string): { start: number; end: number } | null {
  const punctuated = /(?:^|[\s.;])(?:[i|1!l]ngred[i|1!l]ents|ngred[i|1!l]ents|ingred[i|1!l]ent|red[i|1!l]ents|[i|1!l]ents|ents|सामग्री)\s*[:\-—.]+\s*/gi;
  let match: RegExpExecArray | null;
  while ((match = punctuated.exec(text)) !== null) {
    const leadingLen = match[0].length - match[0].replace(/^[.;\s]+/, '').length;
    const before = text.slice(0, match.index + leadingLen).trimEnd().toLowerCase();
    if (/(?:may contain|other|following|traces of)$/.test(before)) {
      continue;
    }
    return {
      start: match.index + leadingLen,
      end: match.index + match[0].length,
    };
  }

  const lineStart = /(?:^|\n)\s*(?:[i|1!l]ngred[i|1!l]ents|ngred[i|1!l]ents|[|1!]ents)\b\s*/gi;
  while ((match = lineStart.exec(text)) !== null) {
    return {
      start: match.index,
      end: match.index + match[0].length,
    };
  }

  const plainWord = /\bingredients\b\s*/gi;
  while ((match = plainWord.exec(text)) !== null) {
    const before = text.slice(0, match.index).trimEnd().toLowerCase();
    if (/(?:may contain|other|following|traces of)$/.test(before)) {
      continue;
    }
    return {
      start: match.index,
      end: match.index + match[0].length,
    };
  }

  return null;
}

function isBoundaryBefore(text: string, index: number): boolean {
  if (index === 0) return true;
  const prev = text[index - 1];
  if (prev === '\n' || prev === '.' || prev === ';' || prev === ',') return true;
  if (/\s/.test(prev)) {
    let cursor = index - 1;
    while (cursor >= 0 && /\s/.test(text[cursor])) cursor -= 1;
    if (cursor < 0) return true;
    const nonSpacePrev = text[cursor];
    return nonSpacePrev === '.' || nonSpacePrev === ';' || nonSpacePrev === ',' || nonSpacePrev === '\n';
  }
  return false;
}

function extractPrecautionaryAndIngredients(text: string): {
  ingredients: string[];
  precautionaryStatements: string[];
} {
  const ingredients: string[] = [];
  const precautionaryStatements: string[] = [];

  const bracketStack: string[] = [];
  let current = '';
  let i = 0;

  const flushIngredient = () => {
    const trimmed = current.trim().replace(/^[,;\s]+|[,;\s]+$/g, '');
    if (trimmed) {
      ingredients.push(trimmed);
    }
    current = '';
  };

  while (i < text.length) {
    const ch = text[i];

    // Only look for precautionary statements and split delimiters outside all brackets.
    if (bracketStack.length === 0) {
      if (isBoundaryBefore(text, i)) {
        const rest = text.slice(i);
        const startMatch = PRECAUTIONARY_START_REGEX.exec(rest);
        if (startMatch) {
          flushIngredient();
          // Consume precautionary statement up to sentence end (`.`, `;`, `\n`, or end of text),
          // respecting brackets inside the statement itself.
          let j = i;
          const innerStack: string[] = [];
          while (j < text.length) {
            const c = text[j];
            if (OPEN_TO_CLOSE[c]) {
              innerStack.push(OPEN_TO_CLOSE[c]);
            } else if (CLOSE_SET.has(c) && innerStack[innerStack.length - 1] === c) {
              innerStack.pop();
            } else if (
              innerStack.length === 0 &&
              (c === '.' || c === ';' || c === '\n')
            ) {
              // Keep trailing period with the statement for natural reading.
              if (c === '.') {
                j += 1;
              }
              break;
            }
            j += 1;
          }

          const statement = text.slice(i, j).trim();
          if (statement) {
            precautionaryStatements.push(statement);
          }
          i = j;
          // Skip delimiter immediately after the statement (e.g. `;` or `\n` or whitespace)
          while (i < text.length && (text[i] === ';' || text[i] === ',' || /\s/.test(text[i]))) {
            i += 1;
          }
          continue;
        }
      }

      if (ch === ',' || ch === ';') {
        flushIngredient();
        i += 1;
        continue;
      }

      // If a period ends the ingredient list immediately before a precautionary clause,
      // treat it as a delimiter so the last ingredient doesn't keep a stray trailing period
      // next to the next line.
      if (ch === '.') {
        let lookahead = i + 1;
        while (lookahead < text.length && /\s/.test(text[lookahead])) {
          lookahead += 1;
        }
        if (
          lookahead < text.length &&
          PRECAUTIONARY_START_REGEX.test(text.slice(lookahead))
        ) {
          flushIngredient();
          i = lookahead;
          continue;
        }
      }
    }

    if (OPEN_TO_CLOSE[ch]) {
      bracketStack.push(OPEN_TO_CLOSE[ch]);
    } else if (CLOSE_SET.has(ch) && bracketStack[bracketStack.length - 1] === ch) {
      bracketStack.pop();
    }

    current += ch;
    i += 1;
  }

  flushIngredient();

  return { ingredients, precautionaryStatements };
}

/**
 * Parses raw ingredient text into display rows and separate precautionary statements.
 * Preserves exact ingredient text, order, and nested brackets without renaming or dropping items.
 * Allergen matching must still run on the full original text, never solely on these rows.
 */
export function parseIngredientsText(rawText: string): ParsedIngredients {
  if (!rawText || !rawText.trim()) {
    return {
      hasIngredientsHeading: false,
      textBeforeHeading: '',
      ingredients: [],
      precautionaryStatements: [],
    };
  }

  const heading = findIngredientsHeading(rawText);
  const hasIngredientsHeading = heading !== null;
  const textBeforeHeading = heading ? rawText.slice(0, heading.start).trim() : '';
  const body = heading ? rawText.slice(heading.end).trim() : rawText.trim();

  const { ingredients, precautionaryStatements } = extractPrecautionaryAndIngredients(body);

  // Also capture any precautionary statement appearing before "INGREDIENTS" so nothing is hidden.
  const beforePrecautions = textBeforeHeading
    ? extractPrecautionaryAndIngredients(textBeforeHeading).precautionaryStatements
    : [];

  return {
    hasIngredientsHeading,
    textBeforeHeading,
    ingredients,
    precautionaryStatements: [...beforePrecautions, ...precautionaryStatements],
  };
}
