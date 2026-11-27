import { topicKeywords } from '../data/mlExamples';
import type { ResearchRun, ResearchTask } from '../types';

export function previewPrediction(input: string) {
  const text = input.trim().toLocaleLowerCase('vi');
  const matchingTopics = topicKeywords.filter(({ pattern }) => pattern.test(text));
  const domain = matchingTopics.find(({ label }) => label !== 'Công nghệ');
  const points = Array.from(text, (char) => char.codePointAt(0) ?? 0);
  const vector = Array.from({ length: 8 }, (_, index) => {
    const value = points.reduce((sum, point, position) => (sum + point * (index + 3) * (position + 1)) % 1999, index);
    return ((value - 999) / 1000).toFixed(3);
  });

  return { label: (domain ?? matchingTopics[0])?.label ?? 'Khác', vector };
}

export function taskLabel(run: ResearchRun | undefined, task: ResearchTask) {
  return !run || run.isExample ? task.topic : previewPrediction(run.query).label;
}
