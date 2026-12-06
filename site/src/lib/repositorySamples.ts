import {
  createArchiMateIndex,
  getElementType,
  impactArchiMate,
  readPropertySchema,
  resolveArchiMateView,
  validateArchiMateModel,
  type ElementType,
} from 'archimaid/language';

// The repository examples on /architecture and /syntax. They are validated with the package at build time, and the
// view cards, the CI annotation and the assistant answer are derived from them, so the pages cannot drift from what
// Archimaid actually does.

export interface SampleFile {
  readonly file: string;
  readonly source: string;
}

const propertySchemaJson = {
  owner: { type: 'string', required: true, appliesTo: ['applicationComponent'] },
  lifecycle: { type: 'string', enum: ['active', 'retiring', 'retired'], appliesTo: ['applicationComponent'] },
};

export const manifest: SampleFile = {
  file: 'archimaid.json',
  source: `${JSON.stringify({ version: 1, model: ['model'], views: ['views'] }, null, 2)}\n`,
};

export const businessModel: SampleFile = {
  file: 'model/business.mmd',
  source: `archimate-model-beta
  element businessActor customer "Customer"
  element businessProcess onboard "Onboard customer"
  customer @==> onboard
`,
};

export const applicationModel: SampleFile = {
  file: 'model/application.mmd',
  source: `archimate-model-beta
  element applicationComponent crm "CRM"
  property crm owner "Commercial IT"
  property crm lifecycle "active"
  property crm domain "Customer Management"
  element applicationComponent portal "Customer portal"
  property portal owner "Digital channels"
  property portal lifecycle "active"
  property portal domain "Customer Management"
  relationship serving supports crm -> onboard
  crm -.=> portal
`,
};

export const dynamicView: SampleFile = {
  file: 'views/customer-apps.mmd',
  source: `archimate-view-beta
  title: Customer Management applications
  include query "type = applicationComponent and property.domain = 'Customer Management'"
  layout auto
`,
};

export const curatedView: SampleFile = {
  file: 'views/onboarding.mmd',
  source: `archimate-view-beta
  title: Customer onboarding
  include customer, onboard, crm
  layout auto
`,
};

const { schema, errors: schemaErrors } = readPropertySchema(propertySchemaJson);
if (!schema || schemaErrors.length > 0) throw new Error(`Sample property schema is invalid: ${schemaErrors.join('; ')}`);

function describe(diagnostics: readonly { file: string; line: number; column: number; message: string }[]): string {
  return diagnostics.map((entry) => `${entry.file}:${entry.line}:${entry.column} ${entry.message}`).join('\n');
}

const validated = validateArchiMateModel([businessModel, applicationModel], { properties: schema });
if (!validated.model || validated.diagnostics.length > 0) {
  throw new Error(`The sample repository no longer validates:\n${describe(validated.diagnostics)}`);
}
const model = validated.model;

export interface ResolvedSampleView {
  readonly file: string;
  readonly title: string;
  readonly kind: 'Dynamic view' | 'Curated view';
  readonly elements: readonly { readonly id: string; readonly name: string; readonly type: ElementType }[];
}

function isElementType(type: string): type is ElementType {
  return getElementType(type) !== undefined;
}

type ResolvedModel = NonNullable<ReturnType<typeof resolveArchiMateView>['model']>;

function resolve(view: SampleFile): ResolvedModel {
  const result = resolveArchiMateView(model, view);
  if (!result.model || result.diagnostics.length > 0) {
    throw new Error(`The sample view ${view.file} no longer resolves:\n${describe(result.diagnostics)}`);
  }
  return result.model;
}

function summarise(view: SampleFile, resolved: ResolvedModel, kind: ResolvedSampleView['kind']): ResolvedSampleView {
  if (!resolved.title) throw new Error(`The sample view ${view.file} needs a title.`);
  const elements = resolved.elements.map(({ id, name, type }) => {
    if (!isElementType(type)) throw new Error(`The sample view ${view.file} contains unknown element type ${type}.`);
    return { id, name, type };
  });
  return { file: view.file, title: resolved.title, kind, elements };
}

const resolvedDynamic = resolve(dynamicView);
const resolvedCurated = resolve(curatedView);
export const sampleViews: readonly ResolvedSampleView[] = [
  summarise(dynamicView, resolvedDynamic, 'Dynamic view'),
  summarise(curatedView, resolvedCurated, 'Curated view'),
];

// A change that adds an application component without its required owner: the annotation CI would show.
const brokenApplication = `${applicationModel.source}  element applicationComponent billing "Billing"\n`;
const broken = validateArchiMateModel([businessModel, { file: applicationModel.file, source: brokenApplication }], {
  properties: schema,
});
const missingOwner = broken.diagnostics.find((entry) => entry.code === 'MISSING_PROPERTY');
if (!missingOwner || broken.diagnostics.length !== 1) {
  throw new Error(`The CI annotation example expected one MISSING_PROPERTY error:\n${describe(broken.diagnostics)}`);
}
const brokenLine = brokenApplication.split('\n')[missingOwner.line - 1];
if (brokenLine === undefined) throw new Error('The CI annotation example points past the end of its file.');

export const ciAnnotation = {
  file: missingOwner.file,
  line: missingOwner.line,
  column: missingOwner.column,
  message: missingOwner.message,
  sourceLine: brokenLine.trim(),
} as const;

// The assistant answer on /architecture is the impact result for CRM, phrased the way an agent would report it.
const index = createArchiMateIndex(
  model,
  new Map([
    [dynamicView.file, resolvedDynamic],
    [curatedView.file, resolvedCurated],
  ]),
);
const impact = impactArchiMate(index, 'crm', { direction: 'both', depth: 2 });
const crm = index.elementsById.get('crm');
const owner = crm?.properties?.owner;
const lifecycle = crm?.properties?.lifecycle;
if (!crm || typeof owner !== 'string' || typeof lifecycle !== 'string') {
  throw new Error('The assistant example needs CRM with a string owner and lifecycle.');
}
const crmLine = applicationModel.source.split('\n').findIndex((line) => line.includes('element applicationComponent crm')) + 1;
const reached = impact.elementIds
  .filter((id) => id !== 'crm')
  .map((id) => {
    const element = index.elementsById.get(id);
    if (!element) throw new Error(`Impact analysis reached unknown element ${id}.`);
    return `  ${id.padEnd(10)}${element.name}`;
  });

export const assistantExample = `> Who owns CRM, and what is affected if we retire it?

CRM (${applicationModel.file}:${crmLine}) is owned by
"${owner}" and is ${lifecycle}.

Reached within 2 declared relationships:
${reached.join('\n')}

Affected views:
${impact.viewIds.map((id) => `  ${id}`).join('\n')}

Only declared relationships are included.`;
