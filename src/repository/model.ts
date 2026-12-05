import type { IToken } from 'chevrotain';
import type { ArchiMateDiagnostic, DeclarationDiagnostics } from '../archimate/diagnostics.js';
import { readArchiMateDeclarations } from '../archimate/document.js';
import type { Declaration } from '../archimate/grammar.js';
import { closeBrace } from '../archimate/lexer.js';
import type { ArchiMateSemanticModel } from '../archimate/model.js';
import { locateSourceSpan } from '../archimate/sources.js';
import type { ArchiMateSourceSpan } from '../archimate/sources.js';
import { readPropertySchema, validatePropertySchema } from '../archimate/propertySchema.js';
import type { ArchiMatePropertySchema } from '../archimate/propertySchema.js';
import { validateDeclarations } from '../archimate/validate.js';

/** The caller supplies source text; this API never reads files or discovers a repository. */
export interface ArchiMateModelSource {
  readonly file: string;
  readonly source: string;
  readonly lineOffset?: number;
}

export interface ArchiMateFileSourceSpan extends ArchiMateSourceSpan {
  readonly file: string;
}

export type ArchiMateModelDiagnostic = ArchiMateDiagnostic & {
  readonly file: string;
  readonly related?: readonly ArchiMateFileSourceSpan[];
};

/** Whole declaration spans in the original inputs, keyed by semantic ID. */
export interface ArchiMateFilePropertySource {
  readonly statement: ArchiMateFileSourceSpan;
  readonly target: ArchiMateFileSourceSpan;
  readonly key: ArchiMateFileSourceSpan;
  readonly value: ArchiMateFileSourceSpan;
}

export interface ArchiMateModelValidationOptions {
  readonly properties?: ArchiMatePropertySchema;
}

export interface ArchiMateSharedModelSources {
  readonly properties: ReadonlyMap<string, ReadonlyMap<string, ArchiMateFilePropertySource>>;
  readonly elements: ReadonlyMap<string, ArchiMateFileSourceSpan>;
  readonly relationships: ReadonlyMap<string, ArchiMateFileSourceSpan>;
  readonly descriptions: ReadonlyMap<string, ArchiMateFileSourceSpan>;
  readonly links: ReadonlyMap<string, ArchiMateFileSourceSpan>;
}

export interface ArchiMateModelValidationResult {
  readonly model?: ArchiMateSemanticModel;
  readonly sources?: ArchiMateSharedModelSources;
  readonly diagnostics: readonly ArchiMateModelDiagnostic[];
}

type ModelInput = ReturnType<typeof readArchiMateDeclarations> & { readonly file: string };

function checkModelStatements(input: ModelInput): void {
  for (const statement of input.declarations ?? []) {
    let token: IToken;
    switch (statement.kind) {
      case 'element':
        if (statement.bounds.last.tokenType !== closeBrace) continue;
        token = statement.bounds.last;
        break;
      case 'query':
        token = statement.value;
        break;
      case 'include':
        token = statement.bounds.first;
        break;
      case 'exclude':
        token = statement.id;
        break;
      case 'property':
      case 'description':
      case 'click':
      case 'relationship':
      case 'connector':
        continue;
      case 'direction':
      case 'layout':
      case 'metadata':
        token = statement.value;
        break;
      case 'nesting':
        token = statement.child;
        break;
      case 'positions':
        token = statement.keyword;
        break;
      case 'note':
        token = statement.bounds.first;
        break;
    }
    input.diagnostics.error(
      'INVALID_MODEL_STATEMENT',
      token,
      'Model documents contain semantic declarations only. Put presentation, notes and nesting in a view or diagram.',
    );
  }
}

/**
 * Resolves all model sources as one namespace before validating references. Input order is retained.
 * Existing diagram parsing remains closed-world; only archimate-model-beta sources are accepted here.
 */
export function validateArchiMateModel(
  sources: readonly ArchiMateModelSource[],
  options: ArchiMateModelValidationOptions = {},
): ArchiMateModelValidationResult {
  if (options.properties) {
    const checked = readPropertySchema(options.properties);
    if (!checked.schema)
      return {
        diagnostics: checked.errors.map((message) => ({
          file: '<property-schema>',
          severity: 'error',
          code: 'INVALID_PROPERTY_SCHEMA',
          message,
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 1,
        })),
      };
  }
  const inputs = sources.map(({ file, source, lineOffset }): ModelInput => ({
    ...readArchiMateDeclarations(source, { ...(lineOffset !== undefined && { lineOffset }) }, 'model'),
    file,
  }));
  const origins = new WeakMap<IToken, ModelInput>();
  const declarations: Declaration[] = [];
  const declaredIds = new Map<string, IToken>();
  for (const input of inputs) {
    for (const token of input.tokens ?? []) origins.set(token, input);
    checkModelStatements(input);
    for (const statement of input.declarations ?? []) {
      declarations.push(statement);
      if ((statement.kind === 'element' || statement.kind === 'relationship') && !declaredIds.has(statement.id.image)) {
        declaredIds.set(statement.id.image, statement.id);
      }
    }
  }
  const originOf = (token: IToken): ModelInput => {
    const origin = origins.get(token);
    if (!origin) throw new Error('Model token has no source document.');
    return origin;
  };
  const span = (first: IToken, last = first): ArchiMateFileSourceSpan => {
    const origin = originOf(first);
    return { file: origin.file, ...locateSourceSpan(first, last, origin.location) };
  };
  const related = new Map<ArchiMateDiagnostic, readonly ArchiMateFileSourceSpan[]>();
  const collector: DeclarationDiagnostics = {
    get hasErrors() {
      return inputs.some(({ diagnostics }) => diagnostics.hasErrors);
    },
    error(code, token, message, relatedTokens) {
      const { diagnostics } = originOf(token);
      diagnostics.error(code, token, message);
      const entry = diagnostics.diagnostics.at(-1);
      if (entry && relatedTokens)
        related.set(
          entry,
          relatedTokens.map((original) => span(original)),
        );
      if (code === 'DUPLICATE_ID') {
        const original = declaredIds.get(token.image);
        const diagnostic = diagnostics.diagnostics.at(-1);
        if (original && diagnostic) related.set(diagnostic, [span(original)]);
      }
    },
    warning(code, start, end, message, relatedTokens) {
      const { diagnostics } = originOf(start);
      diagnostics.warning(code, start, end, message);
      const diagnostic = diagnostics.diagnostics.at(-1);
      if (diagnostic && relatedTokens)
        related.set(
          diagnostic,
          relatedTokens.map((token) => span(token)),
        );
    },
    line(token) {
      return originOf(token).diagnostics.line(token);
    },
  };
  // Incomplete documents make cross-source resolution unreliable. Keep their primary errors only.
  const validated = collector.hasErrors ? undefined : validateDeclarations(declarations, collector);
  if (validated && options.properties) {
    const declarationsById = new Map<string, IToken>(
      validated.statements.elements.map((statement) => [statement.id.image, statement.id]),
    );
    for (const { id, statement } of validated.statements.relationships)
      declarationsById.set(id, statement.kind === 'connector' ? statement.source : statement.id);
    for (const issue of validatePropertySchema(validated.model, options.properties)) {
      const token = issue.missing
        ? declarationsById.get(issue.entityId)
        : validated.statements.properties?.get(issue.entityId)?.get(issue.key)?.value;
      if (!token) throw new Error('A schema issue has no source declaration.');
      collector.error(issue.missing ? 'MISSING_PROPERTY' : 'INVALID_PROPERTY', token, issue.message);
    }
  }
  const diagnostics = inputs.flatMap((input) =>
    input.diagnostics.diagnostics
      .toSorted((left, right) => left.line - right.line || left.column - right.column)
      .map((diagnostic): ArchiMateModelDiagnostic => {
        const locations = related.get(diagnostic);
        return { ...diagnostic, file: input.file, ...(locations && { related: locations }) };
      }),
  );
  if (!validated || collector.hasErrors) return { diagnostics };
  const { statements, model } = validated;
  return {
    model: { elements: model.elements, relationships: model.relationships },
    sources: {
      properties: new Map(
        Array.from(statements.properties ?? [], ([id, entries]) => [
          id,
          new Map(
            Array.from(entries, ([key, statement]) => [
              key,
              {
                statement: span(statement.bounds.first, statement.bounds.last),
                target: span(statement.id),
                key: span(statement.key),
                value: span(statement.value),
              },
            ]),
          ),
        ]),
      ),
      elements: new Map(
        statements.elements.map((statement) => [
          statement.id.image,
          span(statement.bounds.first, statement.bounds.last),
        ]),
      ),
      relationships: new Map(
        statements.relationships.map(({ id, statement }) => [id, span(statement.bounds.first, statement.bounds.last)]),
      ),
      descriptions: new Map(
        Array.from(statements.descriptions, ([id, statement]) => [
          id,
          span(statement.bounds.first, statement.bounds.last),
        ]),
      ),
      links: new Map(
        Array.from(statements.clicks, ([id, statement]) => [id, span(statement.bounds.first, statement.bounds.last)]),
      ),
    },
    diagnostics,
  };
}
