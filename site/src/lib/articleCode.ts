import type { ShikiConfig } from 'astro';
import { validateArchiMate, validateArchiMateModel } from 'archimaid/language';
import { highlightArchiMate } from './highlight';

type LanguageInput = NonNullable<ShikiConfig['langs']>[number];
type Transformer = NonNullable<ShikiConfig['transformers']>[number];

const ARCHIMAID = 'archimaid';

// Shiki only needs to know the name; the tokens come from the site's own highlighter, which reads the package's catalogue.
export const archimaidLanguage: LanguageInput = {
  name: ARCHIMAID,
  scopeName: 'source.archimaid',
  patterns: [],
  repository: {},
};

// Diagrams and model files must pass the validator, so an article can never teach syntax that no longer works. Views
// select from a model the block cannot see, so they are only highlighted.
function assertValid(source: string, label: string): void {
  const header = source.trimStart().split('\n', 1)[0]?.trim();
  const diagnostics =
    header === 'archimate-beta'
      ? validateArchiMate(source).diagnostics
      : header === 'archimate-model-beta'
        ? validateArchiMateModel([{ file: label, source }]).diagnostics
        : [];
  const errors = diagnostics.filter((entry) => entry.severity === 'error');
  if (errors.length > 0) {
    const details = errors.map((entry) => `${entry.line}:${entry.column} ${entry.message}`).join('; ');
    throw new Error(`Article code block ${label} does not validate: ${details}`);
  }
}

const titlePattern = /\btitle="([^"]+)"/;

/**
 * Article code fences accept `title="path/to/file"`, shown as the file name above the block, like the site's code
 * panels. Fences in the `archimaid` language are validated and highlighted with the site's token colours.
 */
export const articleCodeTransformer: Transformer = {
  name: 'archimaid-article-code',
  preprocess(code, options) {
    if (options.lang === ARCHIMAID) assertValid(code, titlePattern.exec(options.meta?.__raw ?? '')?.[1] ?? 'untitled');
    return code;
  },
  code(node) {
    if (this.options.lang !== ARCHIMAID) return;
    const lines = highlightArchiMate(this.source);
    node.children = lines.flatMap((tokens, index) => [
      ...(index > 0 ? [{ type: 'text' as const, value: '\n' }] : []),
      {
        type: 'element' as const,
        tagName: 'span',
        properties: { class: 'line' },
        children: tokens.map((token) => ({
          type: 'element' as const,
          tagName: 'span',
          properties: { class: `tok-${token.kind}` },
          children: [{ type: 'text' as const, value: token.text }],
        })),
      },
    ]);
  },
  root(root) {
    const title = titlePattern.exec(this.options.meta?.__raw ?? '')?.[1];
    if (!title) return;
    const [pre] = root.children;
    if (pre?.type !== 'element') throw new Error(`Code block ${title} did not render as a <pre> element.`);
    root.children = [
      {
        type: 'element',
        tagName: 'figure',
        properties: { class: 'code-panel' },
        children: [
          {
            type: 'element',
            tagName: 'figcaption',
            properties: {},
            children: [{ type: 'text', value: title }],
          },
          pre,
        ],
      },
    ];
  },
};
