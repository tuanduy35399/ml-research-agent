import { ArrowRight, ChartNoAxesColumnIncreasing, Database, FlaskConical, FunctionSquare, GitBranch, Info, ListFilter, Network, SlidersHorizontal, Target } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { dataset, models, trainingStages } from '../data/mlExamples';
import { previewPrediction } from '../services/mlService';
import { PageHeading } from './shared';

const sample = 'AI có thể hỗ trợ giáo viên thiết kế bài giảng như thế nào?';
const metrics = ['Accuracy', 'Precision', 'Recall', 'Macro-F1', 'Training Time'];
const trainingIcons = [Database, ListFilter, GitBranch, Network, FlaskConical, SlidersHorizontal, Target, ArrowRight];
const predictionRoute: Record<string, string> = {
  'Giáo dục': 'Agent nghiên cứu giáo dục',
  'Y tế': 'Agent nghiên cứu y tế',
  'Kinh tế': 'Agent nghiên cứu kinh tế',
  'Công nghệ': 'Agent nghiên cứu công nghệ',
  'Khác': 'Agent đánh giá phạm vi',
};

function Vector({ values }: { values: string[] }) {
  return <><span className="sr-only">Vector minh họa: {values.join(', ')}</span><code className="vector" aria-hidden="true"><span>[</span>{values.map((value, index) => <span className="vector-value" key={index}>{value}</span>)}<span>… ]</span></code></>;
}

function TrainingPipeline() {
  const [active, setActive] = useState(0);
  const selected = trainingStages[active];
  return <section className="training-section" aria-labelledby="training-title">
    <div className="section-head"><h2 id="training-title">Pipeline huấn luyện</h2><span>Kiến trúc dự kiến</span></div>
    <ol className="training-steps" role="list">{trainingStages.map((step, index) => {
      const Icon = trainingIcons[index];
      return <li key={step.id}>
        <button type="button" aria-pressed={active === index} aria-controls="training-detail" onClick={() => setActive(index)}>
          <Icon size={18} aria-hidden="true" /><span><small aria-hidden="true">Bước {index + 1}</small><strong>{step.title}</strong></span>
        </button>
        {index % 4 !== 3 && <ArrowRight className="training-arrow" size={15} aria-hidden="true" />}
      </li>;
    })}</ol>
    <section className="training-detail" id="training-detail" aria-label="Chi tiết giai đoạn" aria-live="polite">
      <div><h3>{selected.title}</h3><p>{selected.description}</p></div>
      <dl><div><dt>Đầu vào</dt><dd>{selected.input}</dd></div><div><dt>Đầu ra</dt><dd>{selected.output}</dd></div></dl>
    </section>
  </section>;
}

export function MLDashboard() {
  const [model, setModel] = useState<(typeof models)[number]['name']>('SVM');
  const [evaluation, setEvaluation] = useState<'matrix' | 'comparison' | 'curve'>('matrix');
  const [query, setQuery] = useState('');
  const [prediction, setPrediction] = useState<ReturnType<typeof previewPrediction> | null>(null);
  const [error, setError] = useState(false);
  const total = dataset.distribution.reduce((sum, item) => sum + item.count, 0);
  const maximum = Math.ceil(Math.max(...dataset.distribution.map((item) => item.count)) / 10) * 10;

  function predict(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) { setError(true); return; }
    setError(false);
    setPrediction(previewPrediction(query));
  }

  return <div className="page-width page-standard ml-page">
    <PageHeading title="Machine Learning" detail="Từ dữ liệu huấn luyện đến nhãn chủ đề dùng để điều phối Agent." />
    <div className="ml-provenance"><Info size={17} aria-hidden="true" /><p>Dataset, vector và dự đoán trên màn hình là minh họa. Chưa có mô hình đã huấn luyện hay kết quả đánh giá.</p></div>
    <TrainingPipeline />
    <div className="ml-top-grid">
      <section className="ml-section dataset-section" aria-labelledby="dataset-title">
        <div className="ml-section-heading"><Database size={19} aria-hidden="true" /><h2 id="dataset-title">Dataset Overview</h2></div>
        <p className="section-detail">{dataset.name} · {total} mẫu · {dataset.distribution.length} nhãn</p>
        <figure className="dataset-chart" aria-labelledby="chart-title">
          <figcaption id="chart-title">Số mẫu theo nhãn chủ đề</figcaption>
          <ul>{dataset.distribution.map(({ label, count }) => <li key={label}><span>{label}</span><span className="bar-track" aria-hidden="true"><span style={{ width: `${count / maximum * 100}%` }} /></span><strong>{count}</strong></li>)}</ul>
          <div className="chart-axis" aria-hidden="true"><span>0</span><span>{maximum / 4}</span><span>{maximum / 2}</span><span>{maximum * 3 / 4}</span><span>{maximum}</span></div>
        </figure>
        <div className="dataset-split"><h3>Phân chia tập dữ liệu</h3><div className="split-bar" aria-hidden="true">{dataset.splits.map(({ label, share }) => <span key={label} style={{ width: `${share}%` }} />)}</div><ul>{dataset.splits.map(({ label, share }) => <li key={label}><span>{label}</span> <strong>{share}%</strong></li>)}</ul></div>
      </section>
      <section className="ml-section embedding-section" aria-labelledby="embedding-title">
        <div className="ml-section-heading"><Network size={19} aria-hidden="true" /><h2 id="embedding-title">Embedding</h2></div>
        <p className="section-detail">Biểu diễn câu hỏi bằng vector đặc trưng để bộ phân loại có thể xử lý.</p>
        <ol className="ml-flow" aria-label="Luồng embedding"><li>Văn bản</li><li>Embedding model</li><li>Vector</li><li>ML Classifier</li></ol>
        <dl className="embedding-meta"><div><dt>Dịch vụ trong README</dt><dd>Jina Embeddings</dd></div><div><dt>Mô hình và số chiều</dt><dd>Chưa cấu hình trong mã</dd></div></dl>
        <div className="embedding-sample"><h3>Văn bản đầu vào</h3><p>{sample}</p><h3>Vector minh họa rút gọn</h3><Vector values={previewPrediction(sample).vector} /></div>
      </section>
    </div>
    <section className="ml-section model-section" aria-labelledby="comparison-title">
      <div className="ml-section-heading"><FlaskConical size={19} aria-hidden="true" /><h2 id="comparison-title">Model Comparison</h2></div>
      <p className="section-detail">Ba mô hình trong phạm vi đồ án. Chỉ số sẽ xuất hiện khi có dữ liệu đánh giá.</p>
      <p className="table-hint">Cuộn ngang để xem đủ chỉ số.</p>
      <div className="table-scroll" role="region" aria-label="Chỉ số đánh giá của các mô hình" tabIndex={0}>
        <table><thead><tr><th scope="col">Mô hình</th>{metrics.map((metric) => <th key={metric} scope="col">{metric}</th>)}</tr></thead><tbody>{models.map((item) => <tr key={item.name}><th scope="row"><strong>{item.name}</strong><small>{item.description}</small></th>{metrics.map((metric) => <td key={metric}><span aria-hidden="true">—</span><span className="sr-only">Chưa có dữ liệu</span></td>)}</tr>)}</tbody></table>
      </div>
    </section>
    <div className="ml-bottom-grid">
      <section className="ml-section evaluation-section" aria-labelledby="evaluation-title">
        <div className="ml-section-heading"><ChartNoAxesColumnIncreasing size={19} aria-hidden="true" /><h2 id="evaluation-title">Model Evaluation</h2></div>
        <p className="section-detail">Chưa chọn mô hình triển khai. Chọn một ứng viên để xem dữ liệu cần cho từng phép đánh giá.</p>
        <div className="evaluation-controls"><label htmlFor="evaluation-model">Mô hình</label><select id="evaluation-model" value={model} onChange={(event) => {
          const next = models.find((item) => item.name === event.target.value)?.name;
          if (!next) return;
          setModel(next);
          if (next !== 'ANN' && evaluation === 'curve') setEvaluation('matrix');
        }}>{models.map(({ name }) => <option key={name}>{name}</option>)}</select></div>
        <div className="evaluation-tabs" role="group" aria-label="Loại đánh giá">
          <button type="button" aria-pressed={evaluation === 'matrix'} onClick={() => setEvaluation('matrix')}>Confusion Matrix</button>
          <button type="button" aria-pressed={evaluation === 'comparison'} onClick={() => setEvaluation('comparison')}>So sánh</button>
          {model === 'ANN' && <button type="button" aria-pressed={evaluation === 'curve'} onClick={() => setEvaluation('curve')}>Training Curve</button>}
        </div>
        <div className="evaluation-empty" role="status">
          <strong>{evaluation === 'matrix' ? `Chưa có ma trận cho ${model}` : evaluation === 'curve' ? 'Chưa có đường cong huấn luyện' : 'Chưa có chỉ số để vẽ biểu đồ'}</strong>
          <p>{evaluation === 'matrix' ? 'Cần nhãn thật và nhãn dự đoán trên cùng tập kiểm thử.' : evaluation === 'curve' ? 'Cần lịch sử loss hoặc accuracy theo từng epoch của ANN.' : 'Cần kết quả đánh giá của các mô hình trên cùng tập kiểm thử.'}</p>
        </div>
      </section>
      <section className="ml-section prediction-section" aria-labelledby="prediction-title">
        <div className="ml-section-heading"><FunctionSquare size={19} aria-hidden="true" /><h2 id="prediction-title">Prediction Playground</h2></div>
        <p className="section-detail">Luồng dự kiến từ câu hỏi đến Agent. Bản thử gắn nhãn bằng từ khóa, vector chỉ dùng minh họa.</p>
        <ol className="ml-flow" aria-label="Luồng dự đoán dự kiến"><li>Câu hỏi</li><li>Embedding</li><li>Phân loại ML</li><li>Nhãn chủ đề</li><li>Điều phối Agent</li></ol>
        <form onSubmit={predict}>
          <label htmlFor="prediction-query">Câu hỏi mẫu</label>
          <textarea id="prediction-query" value={query} maxLength={1200} placeholder="Nhập câu hỏi để thử phân loại…" aria-invalid={error ? true : undefined} aria-describedby={error ? 'prediction-error' : undefined} onChange={(event) => { setQuery(event.target.value); setError(false); setPrediction(null); }} />
          {error && <p className="form-error" id="prediction-error" role="alert">Nhập câu hỏi trước khi thử dự đoán.</p>}
          <div className="prediction-actions"><button className="text-link" type="button" onClick={() => { setQuery(sample); setError(false); setPrediction(null); }}>Điền ví dụ</button><button className="button button-primary" type="submit">Thử dự đoán<ArrowRight size={16} aria-hidden="true" /></button></div>
        </form>
        {prediction && <div className="prediction-result" role="status"><div><strong>Nhãn từ khóa</strong><span className="tag">{prediction.label}</span></div><Vector values={prediction.vector} /><p><strong>Điều phối minh họa</strong> · {predictionRoute[prediction.label]}</p></div>}
      </section>
    </div>
  </div>;
}
