import type { ResearchRun } from '../types';

export function reportMarkdown(run: ResearchRun) {
  return run.markdown;
}

export function downloadReport(run: ResearchRun) {
  const anchor = document.createElement('a');
  anchor.href = `/api/research/${run.id}/report`;
  anchor.download = `bao-cao-${run.id}.md`;
  anchor.click();
}
