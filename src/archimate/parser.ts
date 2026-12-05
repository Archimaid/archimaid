import { ArchiMateError } from './diagnostics.js';
import { readArchiMateDeclarations } from './document.js';
import type { ArchiMateErrorDiagnostic, ArchiMateValidationResult } from './diagnostics.js';
import type { ArchiMateModel } from './model.js';
import { locateSources } from './sources.js';
import { validateDeclarations } from './validate.js';

export { ArchiMateError } from './diagnostics.js';
export type {
  ArchiMateDiagnostic,
  ArchiMateErrorCode,
  ArchiMateErrorDiagnostic,
  ArchiMateSourceRange,
  ArchiMateValidationResult,
  ArchiMateWarningCode,
  ArchiMateWarningDiagnostic,
} from './diagnostics.js';
export { relationshipConnectors } from './lexer.js';
export type {
  ArchiMateAnchorSource,
  ArchiMateDescriptionSource,
  ArchiMateElementSource,
  ArchiMateLinkSource,
  ArchiMateLongFormRelationshipSource,
  ArchiMateNoteSource,
  ArchiMatePositionSource,
  ArchiMateRelationshipSource,
  ArchiMateShorthandRelationshipSource,
  ArchiMateSourceMap,
  ArchiMateSourceSpan,
} from './sources.js';

export interface ArchiMateParseOptions {
  readonly lineOffset?: number;
}

function analyzeArchiMate(source: string, options: ArchiMateParseOptions): ArchiMateValidationResult {
  const parsed = readArchiMateDeclarations(source, options, 'diagram');
  const { diagnostics } = parsed;
  if (!parsed.declarations) return { diagnostics: diagnostics.diagnostics };
  const validated = validateDeclarations(parsed.declarations, diagnostics);
  if (!validated) return { diagnostics: diagnostics.diagnostics };
  return {
    model: validated.model,
    sources: locateSources(validated.statements, parsed.location),
    diagnostics: diagnostics.diagnostics,
  };
}

/**
 * Reports every semantic problem in one pass, sorted by position. Lexical and syntax
 * checks stop at the first problem because later tokens cannot be interpreted reliably.
 */
export function validateArchiMate(source: string, options: ArchiMateParseOptions = {}): ArchiMateValidationResult {
  const { diagnostics, ...result } = analyzeArchiMate(source, options);
  const sorted = diagnostics.toSorted((left, right) => left.line - right.line || left.column - right.column);
  return { ...result, diagnostics: sorted };
}

export function parseArchiMate(source: string, options: ArchiMateParseOptions = {}): ArchiMateModel {
  const { model, diagnostics } = analyzeArchiMate(source, options);
  // Discovery order, not position order, keeps the thrown error identical to earlier releases.
  const error = diagnostics.find((entry): entry is ArchiMateErrorDiagnostic => entry.severity === 'error');
  if (error) throw new ArchiMateError(error.code, error.line, error.column, error.message);
  if (!model) throw new Error('ArchiMate validation produced neither a model nor an error.');
  return model;
}
