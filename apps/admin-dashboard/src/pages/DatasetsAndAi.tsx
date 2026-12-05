import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Send, Sparkles, Upload } from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../lib/api';

export function DatasetsAndAi() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<{ role: string; content: string; sources?: string[] }[]>([
    {
      role: 'assistant',
      content: 'Ask me about top-selling products, category revenue, low stock, expiring items, supplier counts, or inventory turnover. Every answer cites its exact data source.',
      sources: ['SAMPLE_SALES_DATASET', 'SAMPLE_INVENTORY_DATASET'],
    },
  ]);
  const [datasetType, setDatasetType] = useState('SAMPLE_SALES_DATASET');
  const [uploadRes, setUploadRes] = useState<any>(null);

  const { data: registry } = useQuery({
    queryKey: ['data-sources-registry'],
    queryFn: () => apiFetch<any>('/analytics/data-sources'),
  });

  const chatMut = useMutation({
    mutationFn: (q: string) => apiFetch<any>('/ai/chat', { method: 'POST', body: JSON.stringify({ question: q, contextMode: 'ADMIN_BI' }) }),
    onSuccess: (res) => setMessages((m) => [...m, { role: 'assistant', content: res.answer, sources: res.data_sources }]),
  });

  const sendQuestion = (q: string) => {
    if (!q.trim()) return;
    setMessages((m) => [...m, { role: 'user', content: q }]);
    setQuestion('');
    chatMut.mutate(q);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('datasetType', datasetType);
    form.append('file', file);
    const res = await apiFetch<any>('/analytics/datasets/upload', { method: 'POST', body: form });
    setUploadRes(res);
  };

  const reportTypes = [
    'sales_summary',
    'inventory_report',
    'expiry_report',
    'supplier_report',
    'product_performance',
    'reorder_report',
  ];

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl font-bold text-[#8B0000]">AI Business Assistant, Reports &amp; Dataset Registry</h1>

      {/* AI Assistant */}
      <div className="rounded-2xl border border-[#E5CEC0] bg-white overflow-hidden">
        <div className="bg-[#8B0000] px-5 py-3 text-white flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#FFCB05]" />
          <span className="text-sm font-bold">Conversational AI Business Intelligence Assistant (Parameterized RAG)</span>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-[#E5CEC0] bg-[#FAF8F4] px-5 py-2.5">
          {[
            'Which products have the highest sales?',
            'Which products have low stock?',
            'Which products are close to expiry?',
            'Which suppliers have the highest number of products?',
            'Compare sales performance across outlets',
          ].map((q) => (
            <button key={q} onClick={() => sendQuestion(q)} className="rounded-full border border-[#E5CEC0] bg-white px-3 py-1 text-[11px] font-medium hover:border-[#8B0000] hover:text-[#8B0000]">
              {q}
            </button>
          ))}
        </div>
        <div className="h-72 overflow-y-auto space-y-3 p-5">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap ${
                m.role === 'user' ? 'bg-[#8B0000] text-white' : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-800'
              }`}>
                {m.content}
                {m.sources?.length ? <div className="mt-1.5 text-[10px] font-bold text-[#00572B]">Sources: {m.sources.join(', ')}</div> : null}
              </div>
            </div>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); sendQuestion(question); }} className="flex gap-2 border-t border-[#E5CEC0] p-3">
          <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask BI question..." className="flex-1 rounded-xl border border-[#E5CEC0] px-3 py-2 text-xs focus:border-[#8B0000] focus:outline-none" />
          <button className="inline-flex items-center gap-1 rounded-full bg-[#C81017] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B0000]">
            <Send className="h-3.5 w-3.5" /> Ask
          </button>
        </form>
      </div>

      {/* Reports */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5">
        <h2 className="text-sm font-bold mb-3">AI &amp; Operations Exportable Reports (PDF &amp; CSV)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {reportTypes.map((rt) => (
            <div key={rt} className="rounded-xl border border-stone-200 p-3.5 flex items-center justify-between">
              <span className="text-xs font-bold capitalize">{rt.replace('_', ' ')}</span>
              <div className="flex gap-1.5">
                <button onClick={() => downloadProtectedFile(`/ai/reports/${rt}?format=csv`, `${rt}.csv`)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold hover:bg-stone-50">
                  <Download className="h-3 w-3" /> CSV
                </button>
                <button onClick={() => downloadProtectedFile(`/ai/reports/${rt}?format=pdf`, `${rt}.pdf`)} className="inline-flex items-center gap-1 rounded-lg bg-brand-deep px-2.5 py-1 text-[11px] font-semibold text-white">
                  <Download className="h-3 w-3" /> PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Data Source Registry & CSV Upload */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Data Source Registry &amp; Isolated CSV Validator</h2>
            <p className="text-xs text-stone-500">{registry?.provenancePolicy}</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select value={datasetType} onChange={(e) => setDatasetType(e.target.value)} className="rounded-lg border px-2.5 py-1.5">
              <option value="SAMPLE_SALES_DATASET">SAMPLE_SALES_DATASET</option>
              <option value="SAMPLE_INVENTORY_DATASET">SAMPLE_INVENTORY_DATASET</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-deep px-3 py-1.5 font-semibold text-white">
              <Upload className="h-3.5 w-3.5" /> Validate CSV
              <input type="file" accept=".csv" onChange={handleUpload} className="hidden" />
            </label>
          </div>
        </div>

        {uploadRes && (
          <div className="rounded-xl bg-emerald-50 p-3 text-xs text-brand-deep">
            Validated <strong>{uploadRes.validation?.summary?.file_name}</strong>: {uploadRes.validation?.summary?.valid_rows} valid rows, status: {uploadRes.validation?.summary?.data_quality_status}.
          </div>
        )}

        <table className="w-full text-xs">
          <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Label</th><th>Name</th><th>File</th><th>Records</th><th>Quality</th><th>Status</th></tr></thead>
          <tbody>
            {(registry?.sources || []).map((s: any) => (
              <tr key={s.id} className="border-b border-stone-100">
                <td className="py-2 font-mono font-bold text-brand-deep">{s.sourceLabel}</td>
                <td>{s.sourceName}</td>
                <td>{s.fileName || '-'}</td>
                <td>{s.recordCount}</td>
                <td>{s.dataQualityStatus}</td>
                <td>{s.importStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
