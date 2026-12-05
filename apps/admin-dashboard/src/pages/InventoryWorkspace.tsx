import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeftRight, PackagePlus, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function InventoryWorkspace() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'stock' | 'alerts' | 'expiry' | 'reorder' | 'suppliers' | 'movements'>('stock');
  const [selectedWh, setSelectedWh] = useState('');
  const [refDate, setRefDate] = useState('');
  const [stockInForm, setStockInForm] = useState({ warehouseId: '', productId: '', quantity: 50, batchNumber: '', expiryDate: '' });
  const [transferForm, setTransferForm] = useState({ fromWarehouseId: '', toWarehouseId: '', productId: '', quantity: 10 });
  const [msg, setMsg] = useState<string | null>(null);

  const { data: warehouses } = useQuery({ queryKey: ['warehouses'], queryFn: () => apiFetch<any[]>('/inventory/warehouses') });
  const { data: products } = useQuery({ queryKey: ['admin-products-list'], queryFn: () => apiFetch<any>('/products?limit=100') });
  const { data: inventory } = useQuery({
    queryKey: ['inventory-list', selectedWh],
    queryFn: () => apiFetch<any[]>(`/inventory${selectedWh ? `?warehouseId=${selectedWh}` : ''}`),
  });
  const { data: alerts } = useQuery({ queryKey: ['inventory-alerts'], queryFn: () => apiFetch<any>('/inventory/alerts') });
  const { data: expiry } = useQuery({
    queryKey: ['inventory-expiry', refDate],
    queryFn: () => apiFetch<any>(`/inventory/expiry${refDate ? `?referenceDate=${refDate}` : ''}`),
  });
  const { data: suppliers } = useQuery({ queryKey: ['suppliers'], queryFn: () => apiFetch<any[]>('/inventory/suppliers') });
  const { data: pos } = useQuery({ queryKey: ['purchase-orders'], queryFn: () => apiFetch<any[]>('/inventory/purchase-orders') });
  const { data: movements } = useQuery({ queryKey: ['stock-movements'], queryFn: () => apiFetch<any[]>('/inventory/movements') });
  const { data: sampleIntel } = useQuery({
    queryKey: ['ai-sample-inv-intel'],
    queryFn: () => apiFetch<any>('/ai/inventory-insights', { method: 'POST', body: JSON.stringify({}) }),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['inventory-list'] });
    qc.invalidateQueries({ queryKey: ['inventory-alerts'] });
    qc.invalidateQueries({ queryKey: ['inventory-expiry'] });
    qc.invalidateQueries({ queryKey: ['stock-movements'] });
    qc.invalidateQueries({ queryKey: ['purchase-orders'] });
  };

  const stockInMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/stock-in', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: stockInForm.warehouseId || warehouses?.[0]?.id,
          productId: stockInForm.productId || products?.items?.[0]?.id,
          quantity: Number(stockInForm.quantity),
          batchNumber: stockInForm.batchNumber || `B-${Date.now().toString().slice(-5)}`,
          expiryDate: stockInForm.expiryDate || undefined,
        }),
      }),
    onSuccess: () => { setMsg('Stock-In batch recorded!'); invalidateAll(); },
    onError: (e: Error) => setMsg(e.message),
  });

  const transferMut = useMutation({
    mutationFn: () =>
      apiFetch('/inventory/transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromWarehouseId: transferForm.fromWarehouseId || warehouses?.[0]?.id,
          toWarehouseId: transferForm.toWarehouseId || warehouses?.[1]?.id,
          productId: transferForm.productId || products?.items?.[0]?.id,
          quantity: Number(transferForm.quantity),
        }),
      }),
    onSuccess: () => { setMsg('FEFO stock transfer completed!'); invalidateAll(); },
    onError: (e: Error) => setMsg(e.message),
  });

  const receivePoMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/inventory/purchase-orders/${id}/receive`, { method: 'POST' }),
    onSuccess: () => { setMsg('Purchase order received into FEFO warehouse batch!'); invalidateAll(); },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#8B0000]">Inventory &amp; Warehouse Operations (FEFO)</h1>
          <p className="text-xs text-stone-600">Multi-warehouse stock, batch expiry protection, automated 7-type alerts, PO receiving &amp; audit trail</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'stock', label: 'Stock & Transfers' },
            { id: 'alerts', label: `Alerts (${alerts?.totalAlerts ?? 0})` },
            { id: 'expiry', label: 'Expiry Monitor' },
            { id: 'reorder', label: 'Sample Reorder Intel' },
            { id: 'suppliers', label: 'Suppliers & POs' },
            { id: 'movements', label: 'Audit Trail' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-[#8B0000] text-white shadow-sm' : 'border border-[#E5CEC0] bg-white text-stone-700 hover:bg-[#F2EAE7] hover:text-[#8B0000]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && <div className="rounded-xl bg-[#F2EAE7] border border-[#E5CEC0] p-3 text-xs font-medium text-[#8B0000]">{msg}</div>}

      {tab === 'stock' && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Stock In */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-deep">
                <PackagePlus className="h-4 w-4" /> Stock-In (New Batch)
              </h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 text-xs">
                <select value={stockInForm.warehouseId} onChange={(e) => setStockInForm({ ...stockInForm, warehouseId: e.target.value })} className="rounded-lg border p-2">
                  {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <select value={stockInForm.productId} onChange={(e) => setStockInForm({ ...stockInForm, productId: e.target.value })} className="rounded-lg border p-2">
                  {(products?.items || []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <input type="number" value={stockInForm.quantity} onChange={(e) => setStockInForm({ ...stockInForm, quantity: Number(e.target.value) })} placeholder="Quantity" className="rounded-lg border p-2" />
                <input value={stockInForm.batchNumber} onChange={(e) => setStockInForm({ ...stockInForm, batchNumber: e.target.value })} placeholder="Batch # (auto if blank)" className="rounded-lg border p-2" />
                <input type="date" value={stockInForm.expiryDate} onChange={(e) => setStockInForm({ ...stockInForm, expiryDate: e.target.value })} className="rounded-lg border p-2" />
                <button onClick={() => stockInMut.mutate()} className="rounded-lg bg-brand-deep px-4 py-2 font-semibold text-white">
                  Record Stock-In
                </button>
              </div>
            </div>

            {/* Transfer */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-brand-deep">
                <ArrowLeftRight className="h-4 w-4" /> Warehouse Stock Transfer (FEFO)
              </h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 text-xs">
                <select value={transferForm.fromWarehouseId} onChange={(e) => setTransferForm({ ...transferForm, fromWarehouseId: e.target.value })} className="rounded-lg border p-2">
                  {(warehouses || []).map((w) => <option key={w.id} value={w.id}>From: {w.name}</option>)}
                </select>
                <select value={transferForm.toWarehouseId} onChange={(e) => setTransferForm({ ...transferForm, toWarehouseId: e.target.value })} className="rounded-lg border p-2">
                  {(warehouses || []).map((w) => <option key={w.id} value={w.id}>To: {w.name}</option>)}
                </select>
                <select value={transferForm.productId} onChange={(e) => setTransferForm({ ...transferForm, productId: e.target.value })} className="rounded-lg border p-2">
                  {(products?.items || []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <div className="flex gap-2">
                  <input type="number" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: Number(e.target.value) })} className="w-24 rounded-lg border p-2" />
                  <button onClick={() => transferMut.mutate()} className="flex-1 rounded-lg bg-brand-accent px-3 py-2 font-semibold text-white">
                    Transfer
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold">Live Warehouse Stock &amp; Sellable FEFO Balances</h2>
              <select value={selectedWh} onChange={(e) => setSelectedWh(e.target.value)} className="rounded-lg border px-3 py-1.5 text-xs">
                <option value="">All Warehouses</option>
                {(warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-stone-500">
                    <th className="py-2">SKU</th><th>Product</th><th>Warehouse</th><th>On Hand</th><th>Sellable (Non-Expired)</th><th>Expired</th><th>Reorder Lvl</th><th>Value</th>
                  </tr>
                </thead>
                <tbody>
                  {(inventory || []).map((inv) => (
                    <tr key={inv.id} className="border-b border-stone-100">
                      <td className="py-2 font-mono">{inv.product.sku}</td>
                      <td className="font-semibold">{inv.product.name}</td>
                      <td>{inv.warehouse.name}</td>
                      <td>{inv.quantityOnHand}</td>
                      <td className="font-bold text-brand-deep">{inv.sellableQuantity}</td>
                      <td className={inv.expiredQuantity > 0 ? 'font-bold text-rose-600' : 'text-stone-400'}>{inv.expiredQuantity}</td>
                      <td>{inv.reorderLevel}</td>
                      <td>₹{inv.stockValue.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold mb-4">
            <AlertTriangle className="h-4 w-4 text-brand-accent" /> Automated 7-Type Inventory Intelligence Alerts
          </h2>
          <div className="space-y-2.5">
            {(alerts?.alerts || []).map((a: any, idx: number) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 p-3.5 text-xs">
                <div>
                  <span className={`mr-2 rounded-full px-2 py-0.5 font-bold ${
                    a.severity === 'CRITICAL' ? 'bg-rose-100 text-rose-700' : a.severity === 'WARNING' ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'
                  }`}>{a.alertType}</span>
                  <span className="font-semibold text-stone-900">{a.message}</span>
                  <div className="mt-1 text-stone-500">{a.warehouseName} • Action: {a.recommendedAction}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'expiry' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <ShieldAlert className="h-4 w-4 text-rose-600" /> Live Batch Expiry Monitor (FEFO)
              </h2>
              <p className="text-xs text-stone-500">Reference Date: {expiry?.referenceDate}</p>
            </div>
            <input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} className="rounded-lg border px-3 py-1.5 text-xs" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-xl bg-rose-50 p-3"><div className="text-rose-600">Expired (Blocked)</div><div className="text-xl font-bold">{expiry?.summary?.expired ?? 0}</div></div>
            <div className="rounded-xl bg-amber-50 p-3"><div className="text-amber-700">Expiring &lt;= 7 Days</div><div className="text-xl font-bold">{expiry?.summary?.expiring7Days ?? 0}</div></div>
            <div className="rounded-xl bg-yellow-50 p-3"><div className="text-yellow-700">Expiring &lt;= 15 Days</div><div className="text-xl font-bold">{expiry?.summary?.expiring15Days ?? 0}</div></div>
            <div className="rounded-xl bg-emerald-50 p-3"><div className="text-brand-deep">Expiring &lt;= 30 Days</div><div className="text-xl font-bold">{expiry?.summary?.expiring30Days ?? 0}</div></div>
          </div>
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Batch</th><th>Product</th><th>Warehouse</th><th>Qty</th><th>Expiry Date</th><th>Days Left</th><th>Bucket</th></tr></thead>
            <tbody>
              {(expiry?.batches || []).map((b: any) => (
                <tr key={b.batchId} className="border-b border-stone-100">
                  <td className="py-2 font-mono">{b.batchNumber}</td>
                  <td className="font-semibold">{b.productName}</td>
                  <td>{b.warehouseName}</td>
                  <td>{b.quantityRemaining}</td>
                  <td>{String(b.expiryDate).slice(0, 10)}</td>
                  <td>{b.daysUntilExpiry}</td>
                  <td><span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold">{b.bucket}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reorder' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <strong>Rule-Based Recommendations ({sampleIntel?.source_label || 'SAMPLE_INVENTORY_DATASET'}):</strong>{' '}
            Calculated transparently via <code>max(Reorder_Quantity, (Reorder_Level - Stock_Quantity) + round(0.25 * Sales_Volume))</code> — explicitly separated from ML regression predictions.
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left text-stone-500"><th className="py-2">ID</th><th>Product</th><th>Supplier</th><th>Stock / Reorder</th><th>Rec Qty</th><th>Urgency</th><th>Method</th></tr></thead>
              <tbody>
                {(sampleIntel?.reorder_recommendations || []).slice(0, 25).map((r: any) => (
                  <tr key={r.product_id} className="border-b border-stone-100">
                    <td className="py-2 font-mono">{r.product_id}</td>
                    <td className="font-semibold">{r.product_name}</td>
                    <td>{r.supplier_name}</td>
                    <td>{r.stock_quantity} / {r.reorder_level}</td>
                    <td className="font-bold text-brand-deep">{r.recommended_reorder_quantity}</td>
                    <td><span className={`rounded-full px-2 py-0.5 font-bold ${r.urgency === 'CRITICAL' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{r.urgency}</span></td>
                    <td>{r.recommendation_method}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-bold mb-3">Registered Suppliers</h2>
            <div className="space-y-2 text-xs">
              {(suppliers || []).map((s) => (
                <div key={s.id} className="rounded-xl border border-stone-100 p-3">
                  <div className="font-bold text-brand-deep">{s.name} ({s.code})</div>
                  <div className="text-stone-600">{s.contactPerson} • Lead Time: {s.leadTimeDays} days • Rating: {s.rating}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-bold mb-3">Purchase Orders &amp; Goods Receiving</h2>
            <div className="space-y-2.5 text-xs">
              {(pos || []).map((po) => (
                <div key={po.id} className="rounded-xl border border-stone-200 p-3 flex items-center justify-between">
                  <div>
                    <div className="font-bold">{po.poNumber} — {po.supplier?.name}</div>
                    <div className="text-stone-500">{po.warehouse?.name} • ₹{Number(po.totalAmount).toFixed(2)} • Status: <strong>{po.status}</strong></div>
                  </div>
                  {po.status !== 'RECEIVED' && (
                    <button onClick={() => receivePoMut.mutate(po.id)} className="rounded-lg bg-brand-deep px-3 py-1.5 font-semibold text-white">
                      Receive Goods
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
          <h2 className="text-sm font-bold mb-3">Inventory Audit History</h2>
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Time</th><th>Type</th><th>Product</th><th>Warehouse</th><th>Batch</th><th>Qty</th><th>Balance</th><th>Notes</th></tr></thead>
            <tbody>
              {(movements || []).map((m) => (
                <tr key={m.id} className="border-b border-stone-100">
                  <td className="py-2 text-stone-500">{new Date(m.createdAt).toLocaleString()}</td>
                  <td className="font-semibold">{m.movementType}</td>
                  <td>{m.inventory?.product?.name}</td>
                  <td>{m.inventory?.warehouse?.name}</td>
                  <td className="font-mono">{m.batch?.batchNumber || '-'}</td>
                  <td className={m.quantity > 0 ? 'text-brand-fresh font-bold' : 'text-rose-600 font-bold'}>{m.quantity}</td>
                  <td>{m.balanceAfter}</td>
                  <td className="text-stone-500">{m.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
