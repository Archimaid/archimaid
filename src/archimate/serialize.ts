import type { ArchiMateModel } from './model.js';

// Escaped percent signs keep Mermaid from interpreting literal model text as a directive.
const quoted = (value: string): string => JSON.stringify(value).replaceAll('%', '\\u0025');

/** Write a validated diagram model as deterministic, self-contained archimate-beta source. */
export function serializeArchiMate(model: ArchiMateModel): string {
  const lines = ['archimate-beta', '  direction ' + model.direction];
  if (model.layout !== undefined) lines.push('  layout ' + model.layout);
  for (const [key, value] of [
    ['title', model.title],
    ['accTitle', model.accTitle],
    ['accDescr', model.accDescription],
  ] as const) {
    if (value !== undefined) lines.push('  ' + key + ': ' + quoted(value));
  }
  const properties = (
    id: string,
    values: Readonly<Record<string, import('./model.js').ArchiMatePropertyValue>> | undefined,
  ): void => {
    for (const [key, value] of Object.entries(values ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      lines.push(
        '  property ' +
          id +
          ' ' +
          key +
          ' ' +
          (typeof value === 'string' ? quoted(value) : Object.is(value, -0) ? '-0' : String(value)),
      );
    }
  };
  for (const element of model.elements) {
    lines.push('  element ' + element.type + ' ' + element.id + ' ' + quoted(element.name));
    if (element.description !== undefined)
      lines.push('  description ' + element.id + ' ' + quoted(element.description));
    if (element.link) {
      const { href, tooltip, target } = element.link;
      lines.push(
        '  click ' +
          element.id +
          ' href ' +
          quoted(href) +
          (tooltip !== undefined ? ' ' + quoted(tooltip) : '') +
          (target !== undefined ? ' ' + target : ''),
      );
    }
  }
  for (const element of model.elements) properties(element.id, element.properties);
  for (const relationship of model.relationships) {
    lines.push(
      '  relationship ' +
        relationship.type +
        ' ' +
        relationship.id +
        ' ' +
        relationship.source +
        ' -> ' +
        relationship.target +
        (relationship.access !== undefined ? ' access ' + relationship.access : '') +
        (relationship.directed ? ' directed' : '') +
        (relationship.label !== undefined ? ' label ' + quoted(relationship.label) : ''),
    );
  }
  for (const relationship of model.relationships) properties(relationship.id, relationship.properties);
  for (const note of model.notes ?? []) {
    lines.push('  note ' + note.id + ' ' + quoted(note.text) + (note.on !== undefined ? ' on ' + note.on : ''));
  }
  for (const nesting of model.nesting ?? []) {
    lines.push(
      '  nest ' +
        nesting.child +
        ' in ' +
        nesting.parent +
        (nesting.relationship !== undefined ? ' via ' + nesting.relationship : ''),
    );
  }
  if ((model.positions?.length ?? 0) > 0 || (model.anchors?.length ?? 0) > 0) {
    lines.push('  positions {');
    for (const position of model.positions ?? []) {
      if ((position.width === undefined) !== (position.height === undefined)) {
        throw new Error('A position needs both width and height to serialize its size.');
      }
      lines.push(
        '    ' +
          position.id +
          ' at ' +
          String(position.x) +
          ' ' +
          String(position.y) +
          (position.width !== undefined && position.height !== undefined
            ? ' size ' + String(position.width) + 'x' + String(position.height)
            : ''),
      );
    }
    for (const anchor of model.anchors ?? []) {
      if (anchor.source === undefined && anchor.target === undefined)
        throw new Error('An anchor needs at least one side.');
      lines.push(
        '    ' +
          anchor.relationship +
          (anchor.source !== undefined ? ' from ' + anchor.source : '') +
          (anchor.target !== undefined ? ' to ' + anchor.target : ''),
      );
    }
    lines.push('  }');
  }
  return lines.join('\n') + '\n';
}
