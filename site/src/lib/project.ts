import packageJson from '../../../package.json' with { type: 'json' };

function repositoryWebUrl(gitUrl: string): string {
  const match = /^git\+(https:\/\/github\.com\/[^/]+\/[^/]+?)\.git$/.exec(gitUrl);
  if (!match?.[1]) throw new Error(`Unexpected repository URL in package.json: ${gitUrl}`);
  return match[1];
}

const repository = repositoryWebUrl(packageJson.repository.url);

export const project = {
  name: 'Archimaid',
  packageName: packageJson.name,
  version: packageJson.version,
  description: packageJson.description,
  licenseId: packageJson.license,
  repository,
  issues: packageJson.bugs.url,
  newIssue: `${repository}/issues/new/choose`,
  contributing: `${repository}/blob/main/CONTRIBUTING.md`,
  changelog: `${repository}/blob/main/CHANGELOG.md`,
  license: `${repository}/blob/main/LICENSE`,
  reference: `${repository}/blob/main/docs/reference.md`,
  repositoryGuide: `${repository}/blob/main/docs/repository-workflow.md`,
  roadmap: `${repository}/blob/main/docs/enterprise-repository-roadmap.md`,
  exampleRepository: `${repository}/tree/main/examples/shared-model`,
  claudePlugin: 'https://github.com/Archimaid/claude-plugin',
  readme: `${repository}#readme`,
  hostIntegration: `${repository}#host-integration`,
  npm: `https://www.npmjs.com/package/${packageJson.name}`,
  sponsor: packageJson.funding.url,
  designer: 'https://try.archimaid.org',
} as const;
