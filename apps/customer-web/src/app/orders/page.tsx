'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function OrdersHistoryPage() {
  const { user } = useAuth();
  const { data: orders, isLoading } = useQuery({
    queryKey: ['my-orders'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/orders'),
  });

  if (!user) return <div className="mx-auto max-w-4xl p-8 text-sm">Please sign in to view order history.</div>;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Order History</h1>
      {isLoading ? (
        <div className="mt-6 text-sm text-stone-500">Loading orders...</div>
      ) : !orders?.length ? (
        <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-10 text-center text-stone-500">No orders placed yet.</div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((o) => (
            <div key={o.id} className="rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-brand-deep">{o.orderNumber}</span>
                  <span className="ml-3 text-xs text-stone-500">{new Date(o.createdAt).toLocaleString()}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold">{o.status}</span>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-brand-deep">Pay: {o.paymentStatus}</span>
                </div>
              </div>
              <div className="mt-3 text-xs text-stone-600">
                {o.items?.map((i: any) => `${i.title} × ${i.quantity}`).join(', ')}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="font-bold">Total: ₹{Number(o.totalAmount).toFixed(2)}</span>
                <div className="flex gap-2">
                  {o.paymentStatus === 'PENDING' && (
                    <Link href={`/payment?orderId=${o.id}`} className="rounded-lg bg-brand-accent px-3 py-1.5 text-xs font-semibold text-white">
                      Pay Now
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedFile(
                        `/orders/${o.id}/invoice.pdf`,
                        `${o.invoice?.invoiceNumber || o.orderNumber}.pdf`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-[#E5CEC0] px-3 py-1.5 text-xs font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
                  >
                    <FileText className="h-3.5 w-3.5" /> Invoice PDF
                  </button>
                  <Link href={`/order-tracking?order=${o.orderNumber}`} className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold">
                    Track
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
