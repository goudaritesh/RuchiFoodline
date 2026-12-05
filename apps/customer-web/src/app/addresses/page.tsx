'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const schema = z.object({
  label: z.string().min(2),
  recipient: z.string().min(2),
  phone: z.string().min(8),
  line1: z.string().min(4),
  city: z.string().min(2),
  state: z.string().min(2),
  postalCode: z.string().min(4),
});

export default function AddressesPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { register, handleSubmit, reset } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
  });

  const { data: addresses } = useQuery({
    queryKey: ['addresses'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/auth/addresses'),
  });

  const addMut = useMutation({
    mutationFn: (v: z.infer<typeof schema>) =>
      apiFetch('/auth/addresses', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['addresses'] });
      reset();
    },
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['addresses'] }),
  });

  if (!user) return <div className="mx-auto max-w-4xl p-8 text-sm">Please sign in to manage addresses.</div>;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-stone-900">Saved Addresses</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          {(addresses || []).map((a) => (
            <div key={a.id} className="flex items-start justify-between rounded-2xl border border-stone-200 bg-white p-4">
              <div>
                <div className="font-bold text-brand-deep">{a.label} — {a.recipient}</div>
                <div className="mt-1 text-sm text-stone-600">{a.line1}, {a.city}, {a.state} {a.postalCode}</div>
                <div className="text-xs text-stone-500">Phone: {a.phone}</div>
              </div>
              <button onClick={() => delMut.mutate(a.id)} className="text-stone-400 hover:text-rose-600" aria-label="Delete address">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit((v) => addMut.mutate(v))} className="rounded-2xl border border-stone-200 bg-white p-6 space-y-3 h-fit">
          <h2 className="text-lg font-bold">Add New Address</h2>
          <input {...register('label')} placeholder="Label (e.g. Home)" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
          <input {...register('recipient')} placeholder="Recipient Full Name" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
          <input {...register('phone')} placeholder="Phone Number" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
          <input {...register('line1')} placeholder="Address Line 1" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <input {...register('city')} placeholder="City" className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input {...register('state')} placeholder="State" className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            <input {...register('postalCode')} placeholder="PIN" className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
          </div>
          <button className="w-full rounded-xl bg-brand-deep py-2.5 text-sm font-semibold text-white">Save Address</button>
        </form>
      </div>
    </div>
  );
}
