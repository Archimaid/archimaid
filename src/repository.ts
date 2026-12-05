/** Node-only local repository adapter. Import archimaid/language for browser-safe semantics. */
export { loadArchiMateRepository } from './repository/load.js';
export type {
  ArchiMateRepository,
  ArchiMateRepositoryDiagnostic,
  ArchiMateRepositoryErrorCode,
  ArchiMateRepositoryManifest,
  ArchiMateRepositoryResult,
  ArchiMateRepositoryView,
} from './repository/load.js';
