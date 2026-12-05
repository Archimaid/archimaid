import { DiagnosticCollector } from './diagnostics.js';
import { blankFrontmatter } from './frontmatter.js';
import { describeSyntaxError, parseDeclarations } from './grammar.js';
import { describeLexicalError, lexer } from './lexer.js';

/** Parse declarations before resolving references, so model sources can be validated together. */
export function readArchiMateDeclarations(
  source: string,
  options: { readonly lineOffset?: number },
  kind: 'diagram' | 'model' | 'view',
) {
  const withoutByteOrderMark = source.startsWith('\uFEFF') ? source.slice(1) : source;
  const frontmatter = blankFrontmatter(withoutByteOrderMark);
  const { text } = frontmatter;
  const diagnostics = new DiagnosticCollector(text, options.lineOffset ?? 0);
  const location = { lineOffset: options.lineOffset ?? 0, offsetShift: source.length - text.length };
  if (frontmatter.kind === 'unclosed') {
    diagnostics.errorAt(
      'SYNTAX_ERROR',
      diagnostics.sourceRange(1, frontmatter.column, 1, frontmatter.column + 3),
      'The frontmatter block is missing its closing "---" line.',
    );
    return { diagnostics, location };
  }
  const tokenized = lexer.tokenize(text);
  const lexicalError = tokenized.errors[0];
  if (lexicalError) {
    const line = lexicalError.line ?? 1;
    const column = lexicalError.column ?? 1;
    diagnostics.errorAt(
      'LEXICAL_ERROR',
      diagnostics.sourceRange(line, column, line, column + lexicalError.length),
      describeLexicalError(text, lexicalError.offset, lexicalError.length),
    );
    return { diagnostics, location };
  }
  const grammar = parseDeclarations(tokenized.tokens, kind);
  if ('syntaxError' in grammar) {
    const { syntaxError } = grammar;
    diagnostics.error('SYNTAX_ERROR', syntaxError.token, describeSyntaxError(syntaxError, tokenized.tokens));
    return { diagnostics, location };
  }
  return { declarations: grammar.declarations, tokens: tokenized.tokens, diagnostics, location };
}
