import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { withMermaidPage } from './helpers.mjs';

test('curated views resolve in a browser and feed the existing renderer without modifying canonical data', async () => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
      contents: `
        import { validateArchiMateModel, resolveArchiMateView } from 'archimaid/language';
        import { renderArchiMate } from './dist/mermaid/archimateRenderer.js';
        globalThis.archimaidViews = { validateArchiMateModel, resolveArchiMateView, renderArchiMate };
      `,
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    write: false,
  });
  const rendered = await withMermaidPage(async (page) => {
    await page.addScriptTag({ content: outputFiles[0].text });
    return page.evaluate(async () => {
      const { validateArchiMateModel, resolveArchiMateView, renderArchiMate } = globalThis.archimaidViews;
      const shared = validateArchiMateModel([
        {
          file: 'model.mmd',
          source:
            'archimate-model-beta\nelement applicationComponent crm "Customer platform"\nelement businessProcess sales "Sales"\nrelationship serving supports crm -> sales',
        },
      ]);
      if (!shared.model) throw new Error(JSON.stringify(shared.diagnostics));
      const before = JSON.stringify(shared.model);
      const results = [];
      for (const [index, lines] of [
        ['title: Sales landscape', 'include crm, sales', 'note review "Confirm ownership" on crm'],
        ['title: CRM context', 'include sales, crm', 'exclude supports'],
      ].entries()) {
        const result = resolveArchiMateView(shared.model, {
          file: 'view' + index + '.mmd',
          source: ['archimate-view-beta', ...lines].join('\n'),
        });
        if (!result.model || result.diagnostics.length) throw new Error(JSON.stringify(result.diagnostics));
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'resolved-view-' + index;
        document.body.append(svg);
        await renderArchiMate(result.model, svg.id, result.model.title ?? '', {
          palette: 'modern',
          diagramPadding: 24,
          useMaxWidth: true,
          maxRowWidth: 1200,
          background: 'theme',
        });
        results.push({
          elements: Array.from(
            svg.querySelectorAll('[data-archimate-element]'),
            (element) => element.dataset.archimateElement,
          ).sort(),
          relationships: Array.from(
            svg.querySelectorAll('[data-archimate-relationship]'),
            (relationship) => relationship.dataset.archimateRelationship,
          ),
          notes: Array.from(svg.querySelectorAll('[data-archimate-note]'), (note) => note.dataset.archimateNote),
          text: svg.textContent,
          viewBox: svg.getAttribute('viewBox'),
        });
      }
      return { results, unchanged: JSON.stringify(shared.model) === before };
    });
  });
  assert.equal(rendered.unchanged, true);
  for (const result of rendered.results) {
    assert.deepEqual(result.elements, ['crm', 'sales']);
    assert.match(result.text, /Customer platform/);
    assert.ok(result.viewBox);
  }
  assert.deepEqual(rendered.results[0].relationships, ['supports']);
  assert.deepEqual(rendered.results[0].notes, ['review']);
  assert.deepEqual(rendered.results[1].relationships, []);
  assert.deepEqual(rendered.results[1].notes, []);
});
