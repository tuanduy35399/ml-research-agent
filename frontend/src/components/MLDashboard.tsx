import { ArrowRight, ChartNoAxesColumnIncreasing, Database, FlaskConical, FunctionSquare, GitBranch, Info, ListFilter, Network, SlidersHorizontal, Target } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { trainingStages } from '../data/mlExamples';
import { mlService } from '../services/mlService';
import type { MLOverview, PredictionResult } from '../types';
import { PageHeading } from './shared';

const sample = 'How can AI help teachers design lessons?';
const trainingIcons = [Database, ListFilter, GitBranch, Network, FlaskConical, SlidersHorizontal, Target, ArrowRight];
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

function Vector({ values }: { values: number[] }) {
  return <code className="vector">[{values.map((value) => value.toFixed(4)).join(', ')} …]</code>;
}

function TrainingPipeline() {
  const [active, setActive] = useState(0);
  const selected = trainingStages[active];
  const steps = trainingStages.map((step, index) => {
    const Icon = trainingIcons[index];
    return <li key={step.id}>
      <button type="button" aria-pressed={active === index} aria-controls="training-detail" onClick={() => setActive(index)}>
        <Icon size={18} aria-hidden="true" /><span><small>Bước {index + 1}</small><strong>{step.title}</strong></span>
      </button>
      <ArrowRight className="training-arrow" size={15} aria-hidden="true" />
    </li>;
  });

  return <section className="training-section" aria-labelledby="training-title">
    <div className="section-head"><h2 id="training-title">Pipeline huấn luyện</h2><span>Notebook trên Colab</span></div>
    <section className="training-phase" aria-labelledby="training-preparation-title">
      <h3 id="training-preparation-title">Chuẩn bị dữ liệu và tạo vector</h3>
      <ol className="training-steps" role="list">{steps.slice(0, 4)}</ol>
      <p className="training-reuse"><Info size={15} aria-hidden="true" /><span>Nếu dữ liệu và cấu hình embedding không đổi, dùng lại vector đã lưu và <strong>bắt đầu từ bước 5</strong>.</span></p>
    </section>
    <section className="training-phase" aria-labelledby="training-model-title">
      <h3 id="training-model-title">Huấn luyện và đánh giá mô hình</h3>
      <ol className="training-steps training-model-steps" start={5} role="list">{steps.slice(4, 7)}</ol>
    </section>
    <ol className="training-steps training-deployment" start={8} role="list">{steps[7]}</ol>
    <section className="training-detail" id="training-detail" aria-live="polite">
      <div><h3>{selected.title}</h3><p>{selected.description}</p></div>
      <dl><div><dt>Đầu vào</dt><dd>{selected.input}</dd></div><div><dt>Đầu ra</dt><dd>{selected.output}</dd></div></dl>
    </section>
  </section>;
}

export function MLDashboard() {
  const [overview, setOverview] = useState<MLOverview | null>(null);
  const [error, setError] = useState('');
  const [model, setModel] = useState('SVM');
  const [evaluation, setEvaluation] = useState<'matrix' | 'comparison'>('matrix');
  const [query, setQuery] = useState('');
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [predictionError, setPredictionError] = useState('');
  const [predicting, setPredicting] = useState(false);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    mlService.overview().then((data) => {
      if (active) { setOverview(data); setModel(data.selectedModel); }
    }).catch((error: Error) => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);

  async function requestPrediction(saved: boolean) {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setPredicting(true);
    setPredictionError('');
    setPrediction(null);
    try {
      const result = saved ? await mlService.sample(request.signal) : await mlService.predict(query.trim(), request.signal);
      if (request.signal.aborted) return;
      if (saved) setQuery(result.predictions[0].question);
      setPrediction(result);
    } catch (error) {
      if (!request.signal.aborted) setPredictionError(error instanceof Error ? error.message : 'Không dự đoán được.');
    } finally {
      if (!request.signal.aborted) setPredicting(false);
    }
  }

  function predict(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) { setPredictionError('Nhập câu hỏi trước khi dự đoán.'); return; }
    void requestPrediction(false);
  }

  if (error) return <div className="page-width page-standard"><PageHeading title="Machine Learning" detail="Kết quả thực nghiệm" /><p className="notice notice-error" role="alert">{error}</p></div>;
  if (!overview) return <p className="page-width page-standard" role="status">Đang đọc kết quả ML…</p>;

  const { distribution, metrics } = overview;
  const total = distribution.reduce((sum, row) => sum + row.train + row.validation + row.test, 0);
  const maximum = Math.max(...distribution.map((row) => row.train));
  const splitCounts = [
    { label: 'Train', count: distribution.reduce((sum, row) => sum + row.train, 0) },
    { label: 'Validation', count: distribution.reduce((sum, row) => sum + row.validation, 0) },
    { label: 'Test', count: distribution.reduce((sum, row) => sum + row.test, 0) },
  ];
  const result = prediction?.predictions[0];

  return <div className="page-width page-standard ml-page">
    <PageHeading title="Machine Learning" detail="Kết quả thực nghiệm từ Colab và mô hình phân loại dùng trong hệ thống." />
    <div className="ml-provenance"><Info size={17} aria-hidden="true" /><p>Số liệu thật từ ML/ml_results. Mô hình triển khai: {overview.selectedModel}. Chỉ số bên dưới đo trên test; mô hình được chọn bằng validation.</p></div>
    <TrainingPipeline />
    <div className="ml-top-grid">
      <section className="ml-section dataset-section" aria-labelledby="dataset-title">
        <div className="ml-section-heading"><Database size={19} /><h2 id="dataset-title">Dataset Overview</h2></div>
        <p className="section-detail">{overview.dataset} · {total.toLocaleString('vi-VN')} mẫu đã lấy · {distribution.length} nhãn</p>
        <figure className="dataset-chart" aria-labelledby="chart-title">
          <figcaption id="chart-title">Số mẫu train theo chủ đề</figcaption>
          <ul>{distribution.map((row) => <li key={row.label}><span>{row.label}</span><span className="bar-track" aria-hidden="true"><span style={{ width: `${row.train / maximum * 100}%` }} /></span><strong>{row.train}</strong></li>)}</ul>
        </figure>
        <div className="dataset-split"><h3>Phân chia tập dữ liệu</h3><div className="split-bar" aria-hidden="true">{splitCounts.map((row) => <span key={row.label} style={{ width: `${row.count / total * 100}%` }} />)}</div><ul>{splitCounts.map((row) => <li key={row.label}><span>{row.label}</span><strong>{row.count.toLocaleString('vi-VN')}</strong></li>)}</ul></div>
      </section>
      <section className="ml-section embedding-section" aria-labelledby="embedding-title">
        <div className="ml-section-heading"><Network size={19} /><h2 id="embedding-title">Embedding</h2></div>
        <p className="section-detail">Ghép tiêu đề và nội dung câu hỏi, làm sạch rồi gọi Jina API theo batch.</p>
        <ol className="ml-flow"><li>Văn bản</li><li>Jina API</li><li>Vector</li><li>SVM</li></ol>
        <dl className="embedding-meta">
          <div><dt>Model</dt><dd>{overview.embedding.model}</dd></div>
          <div><dt>Task</dt><dd>{overview.embedding.task}</dd></div>
          <div><dt>Số chiều</dt><dd>{overview.embedding.dimensions}</dd></div>
          <div><dt>Chuẩn hóa L2</dt><dd>{overview.embedding.normalized ? 'Có' : 'Không'}</dd></div>
        </dl>
        <div className="embedding-sample"><h3>Nguồn dữ liệu</h3><p>{overview.dataset}</p><p>Không dùng best_answer làm đặc trưng. Test được lấy riêng từ test chính thức.</p></div>
      </section>
    </div>
    <section className="ml-section model-section" aria-labelledby="comparison-title">
      <div className="ml-section-heading"><FlaskConical size={19} /><h2 id="comparison-title">Model Comparison</h2></div>
      <p className="section-detail">Hai mô hình có kết quả thực nghiệm. Chưa có kết quả ANN nên không hiển thị số liệu giả.</p>
      <div className="table-scroll" role="region" aria-label="Kết quả đánh giá trên tập test" tabIndex={0}>
        <table><thead><tr><th>Mô hình</th><th>Accuracy test</th><th>Macro-F1 test</th><th>Macro-F1 validation</th><th>Train (giây)</th></tr></thead><tbody>{metrics.map((row) => <tr key={row.name}><th>{row.name}{row.selected && <small>Được chọn triển khai</small>}</th><td>{percent(row.accuracy)}</td><td>{percent(row.macroF1)}</td><td>{percent(row.validationMacroF1)}</td><td>{row.trainSeconds.toFixed(2)}</td></tr>)}</tbody></table>
      </div>
    </section>
    <div className="ml-bottom-grid">
      <section className="ml-section evaluation-section" aria-labelledby="evaluation-title">
        <div className="ml-section-heading"><ChartNoAxesColumnIncreasing size={19} /><h2 id="evaluation-title">Model Evaluation</h2></div>
        <div className="evaluation-controls"><label htmlFor="evaluation-model">Mô hình</label><select id="evaluation-model" value={model} onChange={(event) => setModel(event.target.value)}>{metrics.map((row) => <option key={row.name}>{row.name}</option>)}</select></div>
        <div className="evaluation-tabs" role="group" aria-label="Loại đánh giá">
          <button aria-pressed={evaluation === 'matrix'} onClick={() => setEvaluation('matrix')}>Confusion Matrix</button>
          <button aria-pressed={evaluation === 'comparison'} onClick={() => setEvaluation('comparison')}>So sánh</button>
        </div>
        {evaluation === 'matrix' ? model === overview.selectedModel
          ? <img className="confusion-image" src={overview.confusionMatrixUrl} alt={`Ma trận nhầm lẫn của ${model} trên 2.000 câu hỏi test`} />
          : <p className="evaluation-empty">Chưa xuất ma trận nhầm lẫn cho {model}.</p>
          : <div className="metric-comparison">{metrics.map((row) => <div key={row.name}><strong>{row.name} · Macro-F1 {percent(row.macroF1)}</strong><progress max={1} value={row.macroF1} aria-label={`Macro-F1 ${row.name}`} /></div>)}</div>}
        <details><summary>Classification report của {overview.selectedModel}</summary><pre className="classification-report">{overview.classificationReport}</pre></details>
      </section>
      <section className="ml-section prediction-section" aria-labelledby="prediction-title">
        <div className="ml-section-heading"><FunctionSquare size={19} /><h2 id="prediction-title">Prediction Playground</h2></div>
        <p className="section-detail">Jina tạo vector rồi SVM chọn một trong {distribution.length} nhãn. Nên nhập tiếng Anh như dữ liệu train.</p>
        <form onSubmit={predict}>
          <label htmlFor="prediction-query">Câu hỏi</label>
          <textarea id="prediction-query" value={query} maxLength={1200} disabled={predicting} placeholder="Nhập câu hỏi cần phân loại…" onChange={(event) => { setQuery(event.target.value); setPredictionError(''); setPrediction(null); }} />
          <div className="prediction-actions"><button className="text-link" type="button" disabled={predicting} onClick={() => { setQuery(sample); setPrediction(null); }}>Điền ví dụ</button><button className="button button-primary" type="submit" disabled={predicting}>{predicting ? 'Đang dự đoán…' : 'Thử dự đoán'}</button></div>
        </form>
        <button className="button button-secondary saved-sample-button" onClick={() => requestPrediction(true)} disabled={predicting}>Thử SVM với mẫu đã embedding</button>
        {predictionError && <p className="form-error" role="alert">{predictionError}</p>}
        {result && <div className="prediction-result" role="status">
          <div><strong>Nhãn dự đoán SVM</strong><span className="tag">{result.topic}</span></div>
          {result.actual_topic && <p>Nhãn thật của mẫu: {result.actual_topic}</p>}
          {result.vector.length > 0 && <Vector values={result.vector} />}
          <p><strong>Ưu tiên nguồn:</strong> {result.search_policy}</p>
        </div>}
      </section>
    </div>
  </div>;
}
