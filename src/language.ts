export { parseArchiMate, validateArchiMate, ArchiMateError, relationshipConnectors } from './archimate/parser.js';
export type {
  ArchiMateDiagnostic,
  ArchiMateErrorCode,
  ArchiMateErrorDiagnostic,
  ArchiMateAnchorSource,
  ArchiMateDescriptionSource,
  ArchiMateElementSource,
  ArchiMateLinkSource,
  ArchiMateLongFormRelationshipSource,
  ArchiMateNoteSource,
  ArchiMateParseOptions,
  ArchiMatePositionSource,
  ArchiMateRelationshipSource,
  ArchiMateShorthandRelationshipSource,
  ArchiMateSourceMap,
  ArchiMateSourceRange,
  ArchiMateSourceSpan,
  ArchiMateValidationResult,
  ArchiMateWarningCode,
  ArchiMateWarningDiagnostic,
} from './archimate/parser.js';
export { gridUnit, layoutPadding } from './archimate/grid.js';
export { elementTypes, getElementType, relationshipNames, relationshipTypes } from './archimate/catalogue.js';
export type {
  AccessMode,
  SpecifiedAccessMode,
  ElementAspect,
  ElementType,
  RelationshipType,
} from './archimate/catalogue.js';
export type {
  ArchiMateAnchor,
  ArchiMateDirection,
  ArchiMateElement,
  ArchiMateLayout,
  ArchiMateLink,
  ArchiMateLinkTarget,
  ArchiMateModel,
  ArchiMateSemanticModel,
  ArchiMateNesting,
  ArchiMateNote,
  ArchiMatePosition,
  ArchiMateRelationship,
  ArchiMateSide,
} from './archimate/model.js';
export { validateArchiMateModel } from './repository/model.js';
export type {
  ArchiMateFileSourceSpan,
  ArchiMateModelDiagnostic,
  ArchiMateModelSource,
  ArchiMateModelValidationResult,
  ArchiMateSharedModelSources,
} from './repository/model.js';
export { resolveArchiMateView } from './views/resolve.js';
export type { ArchiMateViewSources, ArchiMateViewValidationResult } from './views/resolve.js';
export { serializeArchiMate } from './archimate/serialize.js';
export type { ArchiMatePropertyValue } from './archimate/model.js';
export type { ArchiMatePropertySource } from './archimate/sources.js';
export type { ArchiMateFilePropertySource, ArchiMateModelValidationOptions } from './repository/model.js';
export { readPropertySchema, validatePropertySchema } from './archimate/propertySchema.js';
export type { ArchiMatePropertyRule, ArchiMatePropertySchema } from './archimate/propertySchema.js';
export {
  createArchiMateIndex,
  searchArchiMate,
  queryArchiMate,
  traverseArchiMate,
  impactArchiMate,
  ArchiMateQueryError,
} from './repository/intelligence.js';
export type {
  ArchiMateModelIndex,
  ArchiMateSearchHit,
  ArchiMateSearchOptions,
  ArchiMateTraversalOptions,
  ArchiMateTraversalResult,
  ArchiMateImpactResult,
} from './repository/intelligence.js';
