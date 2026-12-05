import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line,
} from 'recharts';
import { apiFetch } from '../lib/api';

export function SalesPrediction() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    Item_Identifier: 'FDA15',
    Item_Weight: 12.5,
    Item_Fat_Content: 'Low Fat',
    Item_Visibility: 0.05,
    Item_Type: 'Dairy',
    Item_MRP: 185,
    Outlet_Identifier: 'OUT049',
    Outlet_Establishment_Year: 1999,
    Outlet_Size: 'Medium',
    Outlet_Location_Type: 'Tier 2',
    Outlet_Type: 'Supermarket Type1',
  });
  const [prediction, setPrediction] = useState<any>(null);

  const { data: perf, isLoading, error } = useQuery({
    queryKey: ['ai-model-performance'],
    queryFn: () => apiFetch<any>('/ai/model-performance'),
  });

  const trainMut = useMutation({
    mutationFn: () => apiFetch('/ai/sales-prediction/train', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai-model-performance'] }),
  });

  const predictMut = useMutation({
    mutationFn: () => apiFetch('/ai/sales-prediction', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: (res) => setPrediction(res),
  });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <strong>Model Scope Notice:</strong> {perf?.disclaimer || 'Trained on unverified external sample dataset (SAMPLE_SALES_DATASET). This is a static sales-value regression model estimating Item_Outlet_Sales from product & outlet attributes, not a future time-series demand forecast.'}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">ML Sales-Value Regression &amp; Evaluation</h1>
          <p className="text-xs text-stone-500">Target: Item_Outlet_Sales • Best Model: <strong>{perf?.best_model || '...'}</strong></p>
        </div>
        <button
          onClick={() => trainMut.mutate()}
          disabled={trainMut.isPending}
          className="rounded-xl bg-brand-deep px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
        >
          {trainMut.isPending ? 'Retraining Scikit-Learn Models...' : 'Retrain & Compare Models'}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          AI Engine offline or unreachable: {(error as Error).message}. Start FastAPI on port 8000.
        </div>
      )}

      {!isLoading && perf && (
        <>
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-bold mb-3">Model Comparison (80/20 Holdout Split — {perf.test_rows} test rows)</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-stone-500">
                  <th className="py-2">Model</th><th>MAE</th><th>RMSE</th><th>R² Score</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(perf.models || []).map((m: any) => (
                  <tr key={m.model_name} className="border-b border-stone-100">
                    <td className="py-2 font-semibold">{m.model_name}</td>
                    <td>{m.mae}</td>
                    <td>{m.rmse}</td>
                    <td>{m.r2_score}</td>
                    <td>
                      {m.model_name === perf.best_model ? (
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-bold text-brand-deep">Selected Best</span>
                      ) : 'Evaluated'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold">Feature Importance ({perf.best_model})</h2>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(perf.feature_importance || []).slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="feature" width={140} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="importance" fill="#8B0000" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
              <h2 className="text-sm font-bold">Actual vs Predicted Sample Values</h2>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={(perf.actual_vs_predicted || []).slice(0, 25)}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="itemIdentifier" tick={{ fontSize: 9 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="actual" stroke="#8B0000" name="Actual" dot={false} />
                    <Line type="monotone" dataKey="predicted" stroke="#00572B" name="Predicted" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Live Inference Form */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-bold">Simulate Sales-Value Estimate</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-4 text-xs">
              <div>
                <label className="font-semibold text-stone-600">Item MRP</label>
                <input type="number" value={form.Item_MRP} onChange={(e) => setForm({ ...form, Item_MRP: Number(e.target.value) })} className="mt-1 w-full rounded-lg border p-2" />
              </div>
              <div>
                <label className="font-semibold text-stone-600">Item Type</label>
                <select value={form.Item_Type} onChange={(e) => setForm({ ...form, Item_Type: e.target.value })} className="mt-1 w-full rounded-lg border p-2">
                  {['Dairy', 'Snack Foods', 'Fruits and Vegetables', 'Soft Drinks', 'Baking Goods', 'Frozen Foods', 'Household'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-stone-600">Outlet Type</label>
                <select value={form.Outlet_Type} onChange={(e) => setForm({ ...form, Outlet_Type: e.target.value })} className="mt-1 w-full rounded-lg border p-2">
                  {['Supermarket Type1', 'Supermarket Type2', 'Supermarket Type3', 'Grocery Store'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-stone-600">Fat Content</label>
                <select value={form.Item_Fat_Content} onChange={(e) => setForm({ ...form, Item_Fat_Content: e.target.value })} className="mt-1 w-full rounded-lg border p-2">
                  <option value="Low Fat">Low Fat</option>
                  <option value="Regular">Regular</option>
                </select>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                onClick={() => predictMut.mutate()}
                className="rounded-xl bg-brand-deep px-5 py-2.5 text-xs font-semibold text-white"
              >
                {predictMut.isPending ? 'Predicting...' : 'Predict Item_Outlet_Sales'}
              </button>
              {prediction && (
                <div className="rounded-xl bg-brand-soft px-4 py-2 text-sm font-bold text-brand-deep">
                  Estimated Item_Outlet_Sales: {prediction.predicted_item_outlet_sales.toLocaleString()} ({prediction.model_used})
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
