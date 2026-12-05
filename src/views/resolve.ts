import { ArchiMateQueryError, createArchiMateIndex, queryArchiMate } from '../repository/intelligence.js';
import type { ArchiMateModelIndex } from '../repository/intelligence.js';
import type { IToken } from 'chevrotain';
import { readArchiMateDeclarations } from '../archimate/document.js';
import type { Declaration } from '../archimate/grammar.js';
import type { ArchiMateModel, ArchiMateSemanticModel } from '../archimate/model.js';
import { locateSourceSpan, locateSources } from '../archimate/sources.js';
import type { ArchiMateSourceMap } from '../archimate/sources.js';
import { validateViewPresentation } from '../archimate/validate.js';
import type { ArchiMateFileSourceSpan, ArchiMateModelDiagnostic, ArchiMateModelSource } from '../repository/model.js';

export type ArchiMateViewSources = Pick<ArchiMateSourceMap, 'notes' | 'positionsBlock' | 'positions' | 'anchors'> & {
  readonly queries?: readonly ArchiMateFileSourceSpan[];
  readonly includes: ReadonlyMap<string, ArchiMateFileSourceSpan>;
  readonly excludes: ReadonlyMap<string, ArchiMateFileSourceSpan>;
};

export interface ArchiMateViewValidationResult {
  readonly model?: ArchiMateModel;
  readonly sources?: ArchiMateViewSources;
  readonly diagnostics: readonly ArchiMateModelDiagnostic[];
}

/**
 * Project an already validated semantic model into a curated view. Canonical data is never modified.
 * Include order selects elements; canonical model order selects relationships between visible endpoints.
 */
export function resolveArchiMateView(
  model: ArchiMateSemanticModel,
  input: ArchiMateModelSource,
): ArchiMateViewValidationResult {
  const parsed = readArchiMateDeclarations(input.source, input, 'view');
  const { diagnostics } = parsed;
  let index: ArchiMateModelIndex | undefined;
  const queries: IToken[] = [];
  const includes = new Map<string, IToken>();
  const excludes = new Map<string, IToken>();
  const presentation: Declaration[] = [];
  const elements = new Map(model.elements.map((element) => [element.id, element]));
  const relationships = new Map(model.relationships.map((relationship) => [relationship.id, relationship]));
  for (const statement of parsed.declarations ?? []) {
    switch (statement.kind) {
      case 'query': {
        queries.push(statement.value);
        const expression: unknown = JSON.parse(statement.value.image);
        if (typeof expression !== 'string') throw new Error('View query token is not text.');
        try {
          index ??= createArchiMateIndex(model);
          for (const hit of queryArchiMate(index, expression, { kind: 'element' })) {
            if (!includes.has(hit.entity.id)) includes.set(hit.entity.id, statement.value);
          }
        } catch (error) {
          if (!(error instanceof ArchiMateQueryError)) throw error;
          diagnostics.error('INVALID_QUERY', statement.value, error.message);
        }
        break;
      }
      case 'include':
        for (const token of statement.ids) {
          if (!elements.has(token.image)) {
            diagnostics.error(
              'INVALID_VIEW_REFERENCE',
              token,
              'Include requires a shared model element. Unknown element "' + token.image + '".',
            );
          } else if (!includes.has(token.image)) {
            includes.set(token.image, token);
          }
        }
        break;
      case 'exclude':
        if (excludes.has(statement.id.image)) {
          diagnostics.error(
            'DUPLICATE_DECLARATION',
            statement.id,
            'Relationship "' + statement.id.image + '" is already excluded.',
          );
        } else {
          excludes.set(statement.id.image, statement.id);
        }
        break;
      case 'element':
      case 'relationship':
      case 'property':
      case 'description':
      case 'click':
        diagnostics.error(
          'INVALID_VIEW_STATEMENT',
          statement.bounds.first,
          'Declare elements, relationships, descriptions and links in an archimate-model-beta document.',
        );
        break;
      case 'connector':
        diagnostics.error(
          'INVALID_VIEW_STATEMENT',
          statement.source,
          'Declare relationships in an archimate-model-beta document.',
        );
        break;
      case 'direction':
      case 'layout':
      case 'metadata':
      case 'note':
      case 'nesting':
      case 'positions':
        presentation.push(statement);
        break;
    }
  }
  for (const [id, token] of excludes) {
    const relationship = relationships.get(id);
    if (!relationship || !includes.has(relationship.source) || !includes.has(relationship.target)) {
      diagnostics.error(
        'INVALID_VIEW_REFERENCE',
        token,
        'Exclude requires a relationship between included elements. Relationship "' +
          id +
          '" is not visible in this view.',
      );
    }
  }
  const selected: ArchiMateSemanticModel = {
    elements: Array.from(includes.keys()).flatMap((id) => {
      const element = elements.get(id);
      return element ? [element] : [];
    }),
    relationships: model.relationships.filter(
      ({ id, source, target }) => includes.has(source) && includes.has(target) && !excludes.has(id),
    ),
  };
  const validated = diagnostics.hasErrors
    ? undefined
    : validateViewPresentation(
        presentation,
        selected,
        includes,
        new Set([...elements.keys(), ...relationships.keys()]),
        diagnostics,
      );
  const reported = diagnostics.diagnostics
    .toSorted((left, right) => left.line - right.line || left.column - right.column)
    .map((diagnostic): ArchiMateModelDiagnostic => ({ ...diagnostic, file: input.file }));
  if (!validated) return { diagnostics: reported };
  const span = (token: IToken): ArchiMateFileSourceSpan => ({
    file: input.file,
    ...locateSourceSpan(token, token, parsed.location),
  });
  const { notes, positionsBlock, positions, anchors } = locateSources(validated.statements, parsed.location);
  return {
    model: validated.model,
    sources: {
      ...(queries.length > 0 && { queries: queries.map(span) }),
      includes: new Map(Array.from(includes, ([id, token]) => [id, span(token)])),
      excludes: new Map(Array.from(excludes, ([id, token]) => [id, span(token)])),
      notes,
      ...(positionsBlock && { positionsBlock }),
      positions,
      anchors,
    },
    diagnostics: reported,
  };
}
