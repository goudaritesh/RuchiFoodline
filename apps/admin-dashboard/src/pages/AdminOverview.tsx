import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { AlertTriangle, IndianRupee, Package, ShoppingCart, Users, Warehouse, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function AdminOverview() {
  const qc = useQueryClient();
  const [channel, setChannel] = useState('');
  const [warehouseId, setWarehouseId] = useState('');

  const { data: warehouses } = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => apiFetch<any[]>('/inventory/warehouses'),
  });

  const qs = new URLSearchParams();
  if (channel) qs.set('channel', channel);
  if (warehouseId) qs.set('warehouseId', warehouseId);

  const { data: dash, isLoading } = useQuery({
    queryKey: ['admin-dashboard', qs.toString()],
    queryFn: () => apiFetch<any>(`/analytics/dashboard?${qs.toString()}`),
  });

  const demoOrderMut = useMutation({
    mutationFn: () => apiFetch('/admin/demo-data', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-dashboard'] }),
  });

  const k = dash?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#8B0000]">Executive Overview</h1>
          <p className="text-xs text-stone-600">
            Source: <span className="font-semibold text-[#00572B]">{dash?.dataSource || 'REAL_AUTHORIZED_DATA'}</span> — Live demo commerce &amp; warehouse state (isolated from external CSV sample datasets)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="rounded-xl border border-[#E5CEC0] bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="">All Sales Channels</option>
            <option value="CUSTOMER_WEB">Customer Web</option>
            <option value="MOBILE_APP">Flutter Mobile</option>
          </select>
          <select
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className="rounded-xl border border-[#E5CEC0] bg-white px-3 py-2 text-xs font-medium"
          >
            <option value="">All Warehouses</option>
            {(warehouses || []).map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <button
            onClick={() => demoOrderMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#C81017] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8B0000]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {demoOrderMut.isPending ? 'Generating...' : 'Generate Demo Order'}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-stone-200" />)}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total Demo Revenue', val: `₹${(k?.totalRevenue ?? 0).toLocaleString()}`, sub: `Retail ₹${k?.retailRevenue ?? 0} | B2B ₹${k?.wholesaleRevenue ?? 0}`, icon: IndianRupee },
              { label: 'Total Orders', val: k?.totalOrders ?? 0, sub: 'Retail + Distributor', icon: ShoppingCart },
              { label: 'Active Products', val: k?.totalProducts ?? 0, sub: 'Spices, Pasta, Combos', icon: Package },
              { label: 'Registered Customers', val: k?.totalCustomers ?? 0, sub: `Distributors: ${k?.totalDistributors ?? 0}`, icon: Users },
              { label: 'Inventory Cost Value', val: `₹${(k?.totalInventoryValue ?? 0).toLocaleString()}`, sub: 'Live warehouse valuation', icon: Warehouse },
              { label: 'Low Stock SKUs', val: k?.lowStockProducts ?? 0, sub: 'At or below reorder level', icon: AlertTriangle, warn: (k?.lowStockProducts ?? 0) > 0 },
              { label: 'Expiring Batches (<=30d)', val: k?.expiringProducts ?? 0, sub: 'Includes expired quarantined', icon: AlertTriangle, warn: (k?.expiringProducts ?? 0) > 0 },
              { label: 'Total Distributors', val: k?.totalDistributors ?? 0, sub: 'B2B wholesale partners', icon: Users },
            ].map((card, idx) => (
              <div key={idx} className="rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span>{card.label}</span>
                  <card.icon className={`h-4 w-4 ${card.warn ? 'text-brand-accent' : 'text-brand-deep'}`} />
                </div>
                <div className="mt-2 text-2xl font-bold text-stone-900">{card.val}</div>
                <div className="mt-1 text-[11px] text-stone-500">{card.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="text-sm font-bold text-stone-900">Live Warehouse Stock vs Reorder Level</h2>
              <p className="text-xs text-stone-500">Real transactional inventory (REAL_AUTHORIZED_DATA)</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(dash?.inventoryDistribution || []).slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                    <XAxis dataKey="sku" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="quantityOnHand" name="Stock On Hand" fill="#8B0000" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="reorderLevel" name="Reorder Level" fill="#EA6020" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
              <h2 className="text-sm font-bold text-stone-900">Live Sales Revenue by Category</h2>
              <p className="text-xs text-stone-500">Confirmed customer orders only (REAL_AUTHORIZED_DATA)</p>
              {dash?.liveSalesByCategory?.length ? (
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dash.liveSalesByCategory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                      <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="revenue" name="Revenue (₹)" fill="#00572B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-12 text-center text-sm text-stone-500">
                  No paid retail orders yet. Click <strong>Generate Demo Order</strong> or complete a checkout on Customer Web!
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
