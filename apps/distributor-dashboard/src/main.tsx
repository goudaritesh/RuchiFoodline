import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, FileText, LogOut, Package, ShoppingCart, Truck, Wallet } from 'lucide-react';
import './index.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const queryClient = new QueryClient();

const DIST_TOKEN_KEY = 'ruchi_dist_token';
const DIST_REFRESH_KEY = 'ruchi_dist_refresh_token';
const DIST_USER_KEY = 'ruchi_dist_user';

class DistApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function getDistStorage(key: string): string | null {
  try {
    const s = window.sessionStorage.getItem(key);
    if (s) return s;
    const l = window.localStorage.getItem(key);
    if (l) window.sessionStorage.setItem(key, l);
    return l;
  } catch {
    return null;
  }
}

function setDistSession(payload: { accessToken: string; refreshToken?: string; user?: unknown }) {
  try {
    window.localStorage.setItem(DIST_TOKEN_KEY, payload.accessToken);
    window.sessionStorage.setItem(DIST_TOKEN_KEY, payload.accessToken);
    if (payload.refreshToken) {
      window.localStorage.setItem(DIST_REFRESH_KEY, payload.refreshToken);
      window.sessionStorage.setItem(DIST_REFRESH_KEY, payload.refreshToken);
    }
    if (payload.user !== undefined) {
      const raw = JSON.stringify(payload.user);
      window.localStorage.setItem(DIST_USER_KEY, raw);
      window.sessionStorage.setItem(DIST_USER_KEY, raw);
    }
  } catch {
    // ignore
  }
}

function getDistUser(): any {
  const raw = getDistStorage(DIST_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function clearDistSession() {
  try {
    for (const key of [DIST_TOKEN_KEY, DIST_REFRESH_KEY, DIST_USER_KEY]) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

let distRefreshPromise: Promise<string | null> | null = null;

async function refreshDistToken(): Promise<string | null> {
  if (distRefreshPromise) return distRefreshPromise;
  const refreshToken = getDistStorage(DIST_REFRESH_KEY);
  if (!refreshToken) return null;

  distRefreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) clearDistSession();
        return null;
      }
      const data = await res.json();
      if (!data?.accessToken) return null;
      setDistSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
      return data.accessToken as string;
    } catch {
      return null;
    } finally {
      distRefreshPromise = null;
    }
  })();

  return distRefreshPromise;
}

async function apiFetch<T>(path: string, options: RequestInit = {}, _retried = false): Promise<T> {
  let token = getDistStorage(DIST_TOKEN_KEY);
  if (!token && getDistStorage(DIST_REFRESH_KEY) && !path.startsWith('/auth/login')) {
    token = await refreshDistToken();
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new DistApiError(
      `Unable to reach the Ruchi API server (${API_URL}). Please ensure the backend service is running.`,
      0,
    );
  }

  if (res.status === 401 && !_retried && !path.startsWith('/auth/login')) {
    const newToken = await refreshDistToken();
    if (newToken) return apiFetch<T>(path, options, true);
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new DistApiError(
      Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'API error',
      res.status,
    );
  }
  return data as T;
}

async function downloadInvoicePdf(order: any, _retried = false): Promise<void> {
  let token = getDistStorage(DIST_TOKEN_KEY);
  if (!token && getDistStorage(DIST_REFRESH_KEY)) {
    token = await refreshDistToken();
  }
  const res = await fetch(`${API_URL}/distributors/orders/${order.id}/invoice.pdf`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401 && !_retried) {
    const fresh = await refreshDistToken();
    if (fresh) return downloadInvoicePdf(order, true);
  }
  if (!res.ok) throw new Error('Could not generate invoice PDF');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${order.invoiceNumber || order.orderNumber}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}

function DistributorPortal() {
  const qc = useQueryClient();
  const [user, setUser] = useState<any>(() => getDistUser());
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('distributor@ruchifoodline.demo');
  const [password, setPassword] = useState('Distributor@1234');
  const [regForm, setRegForm] = useState({ fullName: '', email: '', emailOtp: '', password: '', confirmPassword: '', companyName: '', gstNumber: '', licenseNumber: '' });
  const [distOtpSent, setDistOtpSent] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  useEffect(() => {
    const hasToken = Boolean(getDistStorage(DIST_TOKEN_KEY) || getDistStorage(DIST_REFRESH_KEY));
    if (!hasToken) return;
    apiFetch<any>('/auth/me')
      .then((me) => {
        if (me.primaryRole !== 'DISTRIBUTOR') {
          clearDistSession();
          setUser(null);
          return;
        }
        setDistSession({
          accessToken: getDistStorage(DIST_TOKEN_KEY) || '',
          refreshToken: getDistStorage(DIST_REFRESH_KEY) || undefined,
          user: me,
        });
        setUser(me);
      })
      .catch((e) => {
        if (e instanceof DistApiError && (e.status === 401 || e.status === 403)) {
          clearDistSession();
          setUser(null);
        }
      });
  }, []);

  const [tab, setTab] = useState<'catalog' | 'orders' | 'payments' | 'territory'>('catalog');
  const [bulkCart, setBulkCart] = useState<Record<string, number>>({});
  const [payAmount, setPayAmount] = useState(5000);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const { data: profile } = useQuery({
    queryKey: ['dist-profile'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any>('/distributors/me/profile'),
  });
  const { data: catalog } = useQuery({
    queryKey: ['dist-catalog'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/distributors/me/catalog'),
  });
  const { data: orders } = useQuery({
    queryKey: ['dist-orders'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/distributors/me/orders'),
  });
  const { data: payments } = useQuery({
    queryKey: ['dist-payments'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<any[]>('/distributors/me/payments'),
  });

  const placeBulkMut = useMutation({
    mutationFn: () => {
      const items = Object.entries(bulkCart)
        .filter(([, q]) => q > 0)
        .map(([productId, quantity]) => ({ productId, quantity }));
      return apiFetch('/distributors/orders', { method: 'POST', body: JSON.stringify({ items }) });
    },
    onSuccess: (order: any) => {
      setBulkCart({});
      setBannerMsg(`Bulk Order ${order.orderNumber} placed! Invoice ${order.invoiceNumber} generated.`);
      qc.invalidateQueries({ queryKey: ['dist-orders'] });
      qc.invalidateQueries({ queryKey: ['dist-profile'] });
    },
    onError: (e: Error) => setBannerMsg(e.message),
  });

  const payMut = useMutation({
    mutationFn: () => apiFetch('/distributors/me/payments', { method: 'POST', body: JSON.stringify({ amount: Number(payAmount) }) }),
    onSuccess: () => {
      setBannerMsg('Payment recorded and outstanding balance updated.');
      qc.invalidateQueries({ queryKey: ['dist-payments'] });
      qc.invalidateQueries({ queryKey: ['dist-profile'] });
    },
    onError: (e: Error) => setBannerMsg(e.message),
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    try {
      const res = await apiFetch<any>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      if (res.user.primaryRole !== 'DISTRIBUTOR') throw new Error('Account does not have DISTRIBUTOR role.');
      setDistSession({ accessToken: res.accessToken, refreshToken: res.refreshToken, user: res.user });
      setUser(res.user);
    } catch (e: any) {
      setAuthMsg(e.message);
    }
  };

  const sendDistributorOtp = async () => {
    setAuthMsg(null);
    if (!regForm.email.trim()) {
      setAuthMsg('Enter your genuine business email ID first.');
      return;
    }
    try {
      const res = await apiFetch<{ message: string; sandboxPreviewOtp?: string }>('/auth/send-verification-otp', {
        method: 'POST',
        body: JSON.stringify({ email: regForm.email.trim() }),
      });
      setDistOtpSent(true);
      setAuthMsg(res.sandboxPreviewOtp ? `${res.message} Sandbox OTP: ${res.sandboxPreviewOtp}` : res.message);
    } catch (e: any) {
      setAuthMsg(e.message);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    if (regForm.password !== regForm.confirmPassword) {
      setAuthMsg('Password and Confirm Password must match.');
      return;
    }
    try {
      await apiFetch('/distributors', { method: 'POST', body: JSON.stringify(regForm) });
      setAuthMsg('Registration submitted with verified genuine email! Status is PENDING Admin approval.');
      setAuthTab('login');
    } catch (e: any) {
      setAuthMsg(e.message);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
        <div className="bg-[#8B0000] px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-white sm:text-xs">
          <span className="font-semibold text-[#FFCB05]">B2B WHOLESALE PORTAL</span> &nbsp;|&nbsp; Genuine GST &amp; Email Verified Trade Accounts
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E5CEC0] bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-[#E5CEC0] pb-4">
              <div className="flex items-center gap-2.5">
                <img src="/images/ruchi/ruchi-logo.webp" alt="Ruchi Foodline" className="h-10 w-auto object-contain" />
                <div>
                  <h1 className="font-serif text-xl font-bold text-[#8B0000]">Distributor Portal</h1>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#00572B]">Wholesale &amp; Territory</p>
                </div>
              </div>
              <img src="/images/ruchi/ruchi-50yr-badge.webp" alt="50 Years Heritage" className="h-9 w-auto object-contain" />
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => setAuthTab('login')}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  authTab === 'login' ? 'bg-[#8B0000] text-white' : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-700 hover:border-[#8B0000]'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => setAuthTab('register')}
                className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                  authTab === 'register' ? 'bg-[#8B0000] text-white' : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-700 hover:border-[#8B0000]'
                }`}
              >
                Register Distributor
              </button>
            </div>

            {authMsg && <div className="mt-3 rounded-xl border border-[#E5CEC0] bg-[#F2EAE7] p-3 text-xs text-[#8B0000]">{authMsg}</div>}

            {authTab === 'login' ? (
              <form onSubmit={handleLogin} className="mt-4 space-y-3">
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
                <button className="w-full rounded-full bg-[#C81017] py-2.5 text-sm font-semibold text-white transition hover:bg-[#8B0000]">Sign In to Portal</button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="mt-4 space-y-2.5 text-sm">
                <input required placeholder="Contact Full Name" value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <div className="flex gap-2">
                  <input required type="email" placeholder="Genuine Business Email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="flex-1 rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                  <button type="button" onClick={sendDistributorOtp} className="rounded-xl border border-[#8B0000] px-3 py-2 text-xs font-semibold text-[#8B0000] hover:bg-[#F2EAE7]">
                    {distOtpSent ? 'Resend OTP' : 'Verify Email'}
                  </button>
                </div>
                {distOtpSent && (
                  <input required maxLength={6} placeholder="6-Digit Email OTP" value={regForm.emailOtp} onChange={(e) => setRegForm({ ...regForm, emailOtp: e.target.value })} className="w-full rounded-xl border border-[#00572B] bg-[#F2EAE7] px-3.5 py-2 font-mono" />
                )}
                <input required minLength={8} type="password" placeholder="Strong Password (A-Z, a-z, 0-9, symbol)" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <input required minLength={8} type="password" placeholder="Confirm Password" value={regForm.confirmPassword} onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <input required placeholder="Company Name" value={regForm.companyName} onChange={(e) => setRegForm({ ...regForm, companyName: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <input placeholder="GST Number" value={regForm.gstNumber} onChange={(e) => setRegForm({ ...regForm, gstNumber: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <input placeholder="FSSAI License #" value={regForm.licenseNumber} onChange={(e) => setRegForm({ ...regForm, licenseNumber: e.target.value })} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 focus:border-[#8B0000] focus:outline-none" />
                <button className="w-full rounded-full bg-[#C81017] py-2.5 font-semibold text-white transition hover:bg-[#8B0000]">Submit Application</button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const cartItems = (catalog || []).filter((p) => (bulkCart[p.id] || 0) > 0);
  const cartTotal = cartItems.reduce((s, p) => s + p.wholesalePrice * (bulkCart[p.id] || 0), 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      {/* Heritage Announcement Ribbon */}
      <div className="bg-[#8B0000] px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-white sm:text-xs flex flex-wrap items-center justify-center gap-3">
        <span>
          <span className="font-semibold text-[#FFCB05]">WHOLESALE TRADE</span> &nbsp;|&nbsp;{' '}
          {profile?.companyName || 'Distributor Partner'} • Status:{' '}
          <strong className="text-[#FFCB05]">{profile?.approvalStatus || 'ACTIVE'}</strong>
        </span>
        <a
          href="http://localhost:3000"
          className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-[#FFCB05] hover:bg-white/25"
        >
          ← Customer Storefront
        </a>
      </div>

      {/* White Sticky Header matching Customer Web */}
      <header className="sticky top-0 z-30 border-b border-[#E5CEC0] bg-white px-6 py-3 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <img src="/images/ruchi/ruchi-logo.webp" alt="Ruchi Foodline Logo" className="h-10 w-auto object-contain" />
          <div className="border-l border-[#E5CEC0] pl-2.5 leading-tight">
            <div className="font-serif text-base font-bold text-[#8B0000]">Ruchi Foodline</div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#00572B]">
              B2B Distributor Portal
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'catalog', label: 'Wholesale Catalog', icon: Package },
            { id: 'orders', label: 'Bulk Orders & Invoices', icon: Truck },
            { id: 'payments', label: 'Payments & Balance', icon: Wallet },
            { id: 'territory', label: 'Warehouse & Territory', icon: Building2 },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#8B0000] text-white shadow-sm'
                  : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-700 hover:bg-[#F2EAE7] hover:text-[#8B0000]'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          ))}
          <button
            onClick={async () => {
              const refreshToken = getDistStorage(DIST_REFRESH_KEY);
              try {
                await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
              } catch {
                // ignore
              }
              clearDistSession();
              setUser(null);
            }}
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#E5CEC0] bg-white px-3.5 py-2 text-xs font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 p-6 space-y-6">
        {profile?.approvalStatus !== 'APPROVED' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Your distributor application status is <strong>{profile?.approvalStatus}</strong>. Admin approval is required before placing wholesale orders.
          </div>
        )}
        {bannerMsg && <div className="rounded-xl border border-[#E5CEC0] bg-[#F2EAE7] p-3 text-xs font-semibold text-[#8B0000]">{bannerMsg}</div>}

        {/* KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-4"><div className="text-xs text-stone-500">Credit Limit</div><div className="font-serif text-xl font-bold text-stone-900">₹{Number(profile?.creditLimit || 0).toLocaleString()}</div></div>
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-4"><div className="text-xs text-stone-500">Outstanding Balance</div><div className="font-serif text-xl font-bold text-[#8B0000]">₹{Number(profile?.outstandingBalance || 0).toLocaleString()}</div></div>
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-4"><div className="text-xs text-stone-500">Wholesale Orders</div><div className="font-serif text-xl font-bold text-stone-900">{orders?.length ?? 0}</div></div>
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-4"><div className="text-xs text-stone-500">Assigned Territory</div><div className="text-sm font-bold text-[#00572B] mt-1">{profile?.territory?.name || 'Pending'}</div></div>
        </div>

        {tab === 'catalog' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl border border-[#E5CEC0] bg-white p-5 overflow-x-auto">
              <h2 className="font-serif text-base font-bold text-[#8B0000] mb-3">Distributor-Specific Wholesale Catalog</h2>
              <table className="w-full text-xs">
                <thead><tr className="border-b text-left text-stone-500"><th className="py-2">Product</th><th>Retail</th><th>Wholesale</th><th>MOQ</th><th>Stock</th><th>Order Qty</th></tr></thead>
                <tbody>
                  {(catalog || []).map((p) => (
                    <tr key={p.id} className="border-b border-stone-100">
                      <td className="py-2 font-semibold">{p.name}<div className="text-[10px] text-stone-400">{p.sku} • {p.unitLabel}</div></td>
                      <td className="line-through text-stone-400">₹{p.retailPrice}</td>
                      <td className="font-bold text-brand-deep">₹{p.wholesalePrice}</td>
                      <td>{p.minOrderQuantity}</td>
                      <td>{p.availableStock}</td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          value={bulkCart[p.id] || ''}
                          placeholder={`Min ${p.minOrderQuantity}`}
                          onChange={(e) => setBulkCart({ ...bulkCart, [p.id]: Number(e.target.value) })}
                          className="w-20 rounded-lg border px-2 py-1"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5 h-fit space-y-4">
              <h2 className="flex items-center gap-2 font-serif text-base font-bold text-[#8B0000]"><ShoppingCart className="h-4 w-4 text-[#8B0000]" /> Bulk Order Cart</h2>
              {!cartItems.length ? (
                <p className="text-xs text-stone-500">Enter quantities (&gt;= MOQ) in the wholesale catalog to build a bulk order.</p>
              ) : (
                <>
                  <div className="space-y-2 text-xs">
                    {cartItems.map((i) => (
                      <div key={i.id} className="flex justify-between">
                        <span>{i.name} × {bulkCart[i.id]}</span>
                        <span className="font-bold">₹{(i.wholesalePrice * bulkCart[i.id]).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#E5CEC0] pt-3 flex justify-between font-bold text-[#8B0000]">
                    <span>Wholesale Total</span>
                    <span>₹{cartTotal.toFixed(2)}</span>
                  </div>
                  <button
                    disabled={profile?.approvalStatus !== 'APPROVED' || placeBulkMut.isPending}
                    onClick={() => placeBulkMut.mutate()}
                    className="w-full rounded-full bg-[#C81017] py-2.5 text-xs font-semibold text-white transition hover:bg-[#8B0000] disabled:bg-stone-300"
                  >
                    {placeBulkMut.isPending ? 'Submitting Bulk Order...' : 'Place Wholesale Order'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {tab === 'orders' && (
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5 overflow-x-auto">
            <h2 className="font-serif text-base font-bold text-[#8B0000] mb-3">Bulk Order History, Shipment Tracking &amp; Invoices</h2>
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[#E5CEC0] text-left text-stone-500"><th className="py-2">Order #</th><th>Invoice</th><th>Tracking</th><th>Amount</th><th>Status</th><th>Download</th></tr></thead>
              <tbody>
                {(orders || []).map((o) => (
                  <tr key={o.id} className="border-b border-stone-100">
                    <td className="py-2 font-bold text-[#8B0000]">{o.orderNumber}</td>
                    <td>{o.invoiceNumber}</td>
                    <td className="font-mono">{o.trackingNumber}</td>
                    <td className="font-semibold">₹{Number(o.totalAmount).toFixed(2)}</td>
                    <td>{o.status} ({o.paymentStatus})</td>
                    <td>
                      <button
                        onClick={() => downloadInvoicePdf(o).catch((e: Error) => setBannerMsg(e.message))}
                        className="inline-flex items-center gap-1 rounded-full border border-[#E5CEC0] px-3 py-1 font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
                      >
                        <FileText className="h-3 w-3" /> Invoice PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'payments' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5 space-y-3 h-fit">
              <h2 className="font-serif text-base font-bold text-[#8B0000]">Record Settlement Payment</h2>
              <input type="number" value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2 text-sm focus:border-[#8B0000] focus:outline-none" />
              <button onClick={() => payMut.mutate()} className="rounded-full bg-[#C81017] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#8B0000]">
                Submit Payment Transfer
              </button>
            </div>
            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
              <h2 className="font-serif text-base font-bold text-[#8B0000] mb-3">Payment History</h2>
              <div className="space-y-2 text-xs">
                {(payments || []).map((p) => (
                  <div key={p.id} className="flex justify-between rounded-xl border border-[#E5CEC0] p-3">
                    <div><div className="font-bold">{p.referenceNumber}</div><div className="text-stone-500">{p.method} • {p.status}</div></div>
                    <div className="font-bold text-[#00572B]">₹{Number(p.amount).toFixed(2)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'territory' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
              <h2 className="font-serif text-base font-bold text-[#8B0000]">Territory Details</h2>
              <p className="mt-2 text-sm font-semibold text-[#00572B]">{profile?.territory?.name} ({profile?.territory?.code})</p>
              <p className="text-xs text-stone-600 mt-1">{profile?.territory?.region} • {profile?.territory?.state}</p>
              <p className="text-xs text-stone-500 mt-2">{profile?.territory?.description}</p>
            </div>
            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
              <h2 className="font-serif text-base font-bold text-[#8B0000] mb-2">Assigned Fulfillment Warehouses</h2>
              <div className="space-y-2 text-xs">
                {(profile?.warehouses || []).map((w: any) => (
                  <div key={w.id} className="rounded-xl border border-[#E5CEC0] p-3">
                    <div className="font-bold text-stone-900">{w.warehouse?.name} ({w.warehouse?.code}) {w.isPrimary ? '• Primary' : ''}</div>
                    <div className="text-stone-500">{w.warehouse?.address}, {w.warehouse?.city}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <DistributorPortal />
    </QueryClientProvider>
  </React.StrictMode>,
);
