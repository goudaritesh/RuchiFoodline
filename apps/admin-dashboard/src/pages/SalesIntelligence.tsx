import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell,
} from 'recharts';
import { apiFetch } from '../lib/api';

const COLORS = ['#8B0000', '#00572B', '#EA6020', '#ED1C24', '#D97706', '#39641D', '#B91C1C', '#0D9488'];

export function SalesIntelligence() {
  const [itemType, setItemType] = useState('');
  const [locationType, setLocationType] = useState('');

  const qs = new URLSearchParams();
  if (itemType) qs.set('itemType', itemType);
  if (locationType) qs.set('locationType', locationType);

  const { data, isLoading } = useQuery({
    queryKey: ['sample-sales-analytics', qs.toString()],
    queryFn: () => apiFetch<any>(`/analytics/sales?${qs.toString()}`),
  });

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <strong>Provenance Banner ({data?.sourceLabel || 'SAMPLE_SALES_DATASET'}):</strong>{' '}
        {data?.provenanceNotice || 'External unverified sample dataset (K_class_sales_clean.csv). Figures below do not represent actual Ruchi Foodline company performance.'}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-stone-900">Sample Sales &amp; Outlet Intelligence</h1>
        <div className="flex gap-2">
          <select value={locationType} onChange={(e) => setLocationType(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs">
            <option value="">All Location Tiers</option>
            <option value="Tier 1">Tier 1</option>
            <option value="Tier 2">Tier 2</option>
            <option value="Tier 3">Tier 3</option>
          </select>
          <select value={itemType} onChange={(e) => setItemType(e.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs">
            <option value="">All Item Categories</option>
            {(data?.salesByCategory || []).map((c: any) => (
              <option key={c.category} value={c.category}>{c.category}</option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl bg-stone-200" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="text-xs text-stone-500">Sample Records Analyzed</div>
              <div className="mt-1 text-2xl font-bold">{data?.summary?.recordCount?.toLocaleString()}</div>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="text-xs text-stone-500">Total Sample Outlet Sales (Unverified)</div>
              <div className="mt-1 text-2xl font-bold text-brand-deep">{data?.summary?.totalSampleSales?.toLocaleString()}</div>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="text-xs text-stone-500">Average Profit Margin (%)</div>
              <div className="mt-1 text-2xl font-bold">{data?.summary?.avgProfitPct}%</div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold">Sales by Category (Sample Dataset)</h2>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(data?.salesByCategory || []).slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="totalSales" fill="#8B0000" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold">Outlet Comparison (Sample Dataset)</h2>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data?.outletAnalysis || []} dataKey="totalSales" nameKey="outletIdentifier" outerRadius={95} label>
                      {(data?.outletAnalysis || []).map((_: any, i: number) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold mb-3">Top-Selling Sample Items</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Item</th><th>Type</th><th>Avg Profit</th><th className="text-right">Sales</th></tr></thead>
                  <tbody>
                    {(data?.topSellingProducts || []).slice(0, 8).map((p: any) => (
                      <tr key={p.itemIdentifier} className="border-b border-stone-100">
                        <td className="py-2 font-semibold">{p.itemIdentifier}</td>
                        <td>{p.itemType}</td>
                        <td>{p.avgProfitPct}%</td>
                        <td className="text-right font-bold text-brand-deep">{p.totalSales.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold mb-3">Underperforming / Slow-Moving Sample Items</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Item</th><th>Type</th><th>Avg MRP</th><th className="text-right">Sales</th></tr></thead>
                  <tbody>
                    {(data?.slowMovingProducts || []).slice(0, 8).map((p: any) => (
                      <tr key={p.itemIdentifier} className="border-b border-stone-100">
                        <td className="py-2 font-semibold">{p.itemIdentifier}</td>
                        <td>{p.itemType}</td>
                        <td>{p.avgMrp}</td>
                        <td className="text-right font-semibold text-brand-accent">{p.totalSales.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
