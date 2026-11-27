import type { ResearchRun } from '../types';

export function reportMarkdown(run: ResearchRun) {
  const { report } = run;
  const sourceNumber = (id: string) => report.sources.findIndex((source) => source.id === id) + 1;
  const sections = report.sections.map((section) => {
    const citations = section.sourceIds.map((id) => `[[${sourceNumber(id)}]](#source-${sourceNumber(id)})`).join(' ');
    return `## ${section.title}\n\n${section.paragraphs.join('\n\n')}${citations ? ` ${citations}` : ''}`;
  });
  const sourceList = report.sources.map((source, index) => `<a id="source-${index + 1}"></a>\n${index + 1}. [${source.publisher} · ${source.title}](${source.url})`);
  const query = run.query.replace(/\r?\n/g, '\n> ');
  return [`# ${report.title.replace(/\s+/g, ' ')}`, '> Báo cáo mô phỏng. Nội dung và nguồn minh họa chưa được kiểm chứng cho phiên này.', `**Câu hỏi ban đầu**\n\n> ${query}`, ...sections, '## Nguồn tham khảo', sourceList.length ? sourceList.join('\n\n') : 'Chưa có nguồn tham khảo cho phiên này.'].join('\n\n') + '\n';
}

export function downloadReport(run: ResearchRun) {
  const blob = new Blob([reportMarkdown(run)], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const fileName = run.report.title.toLocaleLowerCase('vi').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 70);
  anchor.href = url;
  anchor.download = `${fileName || 'nghien-cuu'}-${run.id.slice(0, 8)}.md`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
