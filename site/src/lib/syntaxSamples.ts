import { validateArchiMate } from 'archimaid/language';
import customLayoutExample from '../../../examples/custom-layout.mmd?raw';

// Every diagram on /syntax must validate without errors or warnings, so the page only ever teaches working syntax.
function validDiagram(name: string, source: string): string {
  const { diagnostics } = validateArchiMate(source);
  if (diagnostics.length > 0) {
    const report = diagnostics.map((entry) => `${entry.line}:${entry.column} ${entry.message}`).join('\n');
    throw new Error(`The ${name} sample on the syntax page no longer validates:\n${report}`);
  }
  return source;
}

export const anatomy = validDiagram(
  'anatomy',
  `archimate-beta
  layout auto
  accTitle: Online ordering

  element businessActor customer "Customer"
  element applicationService ordering "Ordering API"
  element applicationComponent shop "Web shop"

  ordering --> customer
  shop ..|> ordering
`,
);

export const nesting = validDiagram(
  'nesting',
  `archimate-beta
  element applicationComponent suite "Order suite" {
    element applicationComponent orders "Orders"
    element applicationComponent billing "Billing"
  }
  suite *-- orders
  suite *-- billing
`,
);

export const notes = validDiagram(
  'notes',
  `archimate-beta
  element applicationComponent suite "Order suite"
  element applicationComponent billing "Billing"
  note review "Confirm retry behaviour" on suite
  note handoff "Billing receives the order"
  billing --- handoff
`,
);

// The layout excerpt comes from the packaged example, so it stays in step with what the designer opens.
validDiagram('custom layout example', customLayoutExample);
const positions = /^ {2}positions \{\n[\s\S]*?^ {2}\}$/m.exec(customLayoutExample)?.[0];
if (!positions || !/^ {2}layout custom$/m.test(customLayoutExample)) {
  throw new Error('examples/custom-layout.mmd no longer has `layout custom` and a positions block.');
}
export const customLayout = { file: 'custom-layout.mmd', excerpt: `  layout custom\n  …\n${positions}\n` };
