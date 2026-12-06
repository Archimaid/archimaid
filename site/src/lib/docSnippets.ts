import repositoryWorkflow from '../../../docs/repository-workflow.md?raw';

// Code shown on the site that also appears in the docs is read from the docs, so the two cannot disagree.
function fencedBlock(markdown: string, language: string, source: string): string {
  const match = new RegExp('```' + language + '\\n([\\s\\S]*?)```').exec(markdown);
  if (!match?.[1]) throw new Error(`${source} has no \`\`\`${language} block; update the site to match the docs.`);
  return match[1];
}

export const ciWorkflow = fencedBlock(repositoryWorkflow, 'yaml', 'docs/repository-workflow.md');
