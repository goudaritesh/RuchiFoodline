'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, FileText } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '@/lib/api';

function ConfirmationContent() {
  const sp = useSearchParams();
  const orderId = sp.get('orderId') || '';

  const { data: order } = useQuery({
    queryKey: ['order-confirm', orderId],
    enabled: Boolean(orderId),
    queryFn: () => apiFetch<any>(`/orders/${orderId}`),
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-14 w-14 text-brand-fresh" />
        <h1 className="mt-4 text-2xl font-bold text-stone-900">Order Confirmed!</h1>
        <p className="mt-2 text-sm text-stone-600">
          Your payment has been verified and warehouse inventory has been updated transactionally via FEFO.
        </p>

        {order && (
          <div className="mt-6 rounded-xl bg-stone-50 p-4 text-left text-sm space-y-1.5">
            <div className="flex justify-between"><span className="text-stone-500">Order Number</span><span className="font-bold">{order.orderNumber}</span></div>
            <div className="flex justify-between"><span className="text-stone-500">Status</span><span className="font-semibold text-brand-deep">{order.status}</span></div>
            <div className="flex justify-between"><span className="text-stone-500">Invoice</span><span>{order.invoice?.invoiceNumber}</span></div>
            <div className="flex justify-between"><span className="text-stone-500">Tracking</span><span>{order.shipment?.trackingNumber}</span></div>
            <div className="flex justify-between border-t border-stone-200 pt-2"><span className="font-semibold">Total Paid</span><span className="font-bold text-brand-deep">₹{Number(order.totalAmount).toFixed(2)}</span></div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href={`/order-tracking?order=${order?.orderNumber || orderId}`} className="rounded-full bg-[#C81017] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#8B0000]">
            Track Order
          </Link>
          {order?.id && (
            <button
              type="button"
              onClick={() =>
                downloadAuthenticatedFile(
                  `/orders/${order.id}/invoice.pdf`,
                  `${order.invoice?.invoiceNumber || order.orderNumber}.pdf`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5CEC0] bg-[#FAF8F4] px-5 py-2.5 text-sm font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
            >
              <FileText className="h-4 w-4" /> Download Invoice PDF
            </button>
          )}
          <Link href="/products" className="rounded-full border border-stone-300 px-5 py-2.5 text-sm font-semibold text-stone-700 hover:border-[#8B0000]">
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function OrderConfirmationPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading confirmation...</div>}>
      <ConfirmationContent />
    </Suspense>
  );
}
