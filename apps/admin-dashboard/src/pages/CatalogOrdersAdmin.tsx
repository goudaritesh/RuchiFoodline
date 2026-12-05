import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../lib/api';

export function CatalogOrdersAdmin() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'orders' | 'products' | 'distributors' | 'users'>('orders');
  const [newProd, setNewProd] = useState({ name: '', sku: '', slug: '', categoryId: '', basePrice: 80, mrp: 95, costPrice: 45, description: 'Portfolio grocery item' });

  const { data: orders } = useQuery({ queryKey: ['admin-orders'], queryFn: () => apiFetch<any[]>('/orders') });
  const { data: products } = useQuery({ queryKey: ['admin-products'], queryFn: () => apiFetch<any>('/products?limit=100') });
  const { data: categories } = useQuery({ queryKey: ['admin-categories'], queryFn: () => apiFetch<any[]>('/categories') });
  const { data: distributors } = useQuery({ queryKey: ['admin-distributors'], queryFn: () => apiFetch<any[]>('/distributors') });
  const { data: users } = useQuery({ queryKey: ['admin-users'], queryFn: () => apiFetch<any[]>('/users') });

  const orderStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-orders'] }),
  });

  const approveDistMut = useMutation({
    mutationFn: ({ id, approvalStatus }: { id: string; approvalStatus: string }) =>
      apiFetch(`/distributors/${id}/approval`, { method: 'PATCH', body: JSON.stringify({ approvalStatus }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-distributors'] }),
  });

  const createProdMut = useMutation({
    mutationFn: () =>
      apiFetch('/products', {
        method: 'POST',
        body: JSON.stringify({ ...newProd, categoryId: newProd.categoryId || categories?.[0]?.id }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-products'] }),
  });

  const updateUserRoleMut = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) =>
      apiFetch(`/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-2xl font-bold text-[#8B0000]">Commerce, Distributors &amp; RBAC Management</h1>
        <div className="flex flex-wrap gap-2">
          {(['orders', 'products', 'distributors', 'users'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full px-4 py-2 text-xs font-semibold capitalize transition ${
                tab === t ? 'bg-[#8B0000] text-white shadow-sm' : 'border border-[#E5CEC0] bg-white text-stone-700 hover:bg-[#F2EAE7] hover:text-[#8B0000]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'orders' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b border-[#E5CEC0] text-left text-stone-500"><th className="py-2">Order #</th><th>Customer</th><th>Total</th><th>Payment</th><th>Status</th><th>Update</th><th>Invoice</th></tr></thead>
            <tbody>
              {(orders || []).map((o) => (
                <tr key={o.id} className="border-b border-stone-100">
                  <td className="py-2 font-bold text-[#8B0000]">{o.orderNumber}</td>
                  <td>{o.user?.fullName} ({o.user?.email})</td>
                  <td className="font-semibold">₹{Number(o.totalAmount).toFixed(2)}</td>
                  <td>{o.paymentStatus}</td>
                  <td><span className="rounded-full bg-[#F2EAE7] px-2.5 py-0.5 font-semibold text-[#8B0000]">{o.status}</span></td>
                  <td>
                    <select
                      value={o.status}
                      onChange={(e) => orderStatusMut.mutate({ id: o.id, status: e.target.value })}
                      className="rounded-lg border border-[#E5CEC0] px-2 py-1"
                    >
                      {['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/orders/${o.id}/invoice.pdf`, `${o.invoice?.invoiceNumber || o.orderNumber}.pdf`)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E5CEC0] px-2.5 py-1 font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
                    >
                      <FileText className="h-3 w-3" /> PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 bg-white p-5">
            <h2 className="text-sm font-bold mb-3">Create Product</h2>
            <div className="grid gap-2.5 sm:grid-cols-4 text-xs">
              <input placeholder="Product Name" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value, slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-') })} className="rounded-lg border p-2" />
              <input placeholder="SKU (e.g. RCH-NEW-01)" value={newProd.sku} onChange={(e) => setNewProd({ ...newProd, sku: e.target.value })} className="rounded-lg border p-2" />
              <select value={newProd.categoryId} onChange={(e) => setNewProd({ ...newProd, categoryId: e.target.value })} className="rounded-lg border p-2">
                {(categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <div className="flex gap-2">
                <input type="number" placeholder="Price" value={newProd.basePrice} onChange={(e) => setNewProd({ ...newProd, basePrice: Number(e.target.value) })} className="w-20 rounded-lg border p-2" />
                <button onClick={() => createProdMut.mutate()} className="flex-1 rounded-lg bg-brand-deep px-3 py-2 font-semibold text-white">Add</button>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left text-stone-500"><th className="py-2">SKU</th><th>Name</th><th>Category</th><th>Price</th><th>MRP</th><th>FEFO Stock</th></tr></thead>
              <tbody>
                {(products?.items || []).map((p: any) => (
                  <tr key={p.id} className="border-b border-stone-100">
                    <td className="py-2 font-mono">{p.sku}</td>
                    <td className="font-semibold">{p.name}</td>
                    <td>{p.category?.name}</td>
                    <td>₹{p.basePrice}</td>
                    <td>₹{p.mrp}</td>
                    <td className="font-bold text-brand-deep">{p.availableStock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'distributors' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Company</th><th>Contact</th><th>Territory</th><th>Status</th><th>Balance</th><th>Actions</th></tr></thead>
            <tbody>
              {(distributors || []).map((d) => (
                <tr key={d.id} className="border-b border-stone-100">
                  <td className="py-2 font-bold">{d.companyName}</td>
                  <td>{d.user?.email}</td>
                  <td>{d.territory?.name || 'Unassigned'}</td>
                  <td><span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold">{d.approvalStatus}</span></td>
                  <td>₹{Number(d.outstandingBalance).toFixed(2)}</td>
                  <td className="flex gap-1.5 py-2">
                    <button onClick={() => approveDistMut.mutate({ id: d.id, approvalStatus: 'APPROVED' })} className="rounded-lg bg-brand-deep px-2.5 py-1 text-white font-semibold">Approve</button>
                    <button onClick={() => approveDistMut.mutate({ id: d.id, approvalStatus: 'REJECTED' })} className="rounded-lg border border-rose-300 px-2.5 py-1 text-rose-700 font-semibold">Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5 overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Name</th><th>Email</th><th>Primary Role</th><th>Change Role</th></tr></thead>
            <tbody>
              {(users || []).map((u) => (
                <tr key={u.id} className="border-b border-stone-100">
                  <td className="py-2 font-semibold">{u.fullName}</td>
                  <td>{u.email}</td>
                  <td>{u.primaryRole}</td>
                  <td>
                    <select
                      value={u.primaryRole}
                      onChange={(e) => updateUserRoleMut.mutate({ id: u.id, role: e.target.value })}
                      className="rounded-lg border px-2 py-1"
                    >
                      {['CUSTOMER', 'ADMIN', 'INVENTORY_MANAGER', 'DISTRIBUTOR'].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
