import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BarChart3, Boxes, BrainCircuit, LayoutDashboard, LogOut, MapPin, Package, Sparkles } from 'lucide-react';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { ADMIN_AUTH_EVENT, AdminApiError, apiFetch, clearAdminSession, getAdminStorage, getAdminUser, setAdminSession } from './lib/api';
import { auth as firebaseAuth } from './lib/firebase';

const AdminOverview = lazy(() => import('./pages/AdminOverview').then((m) => ({ default: m.AdminOverview })));
const SalesIntelligence = lazy(() => import('./pages/SalesIntelligence').then((m) => ({ default: m.SalesIntelligence })));
const SalesPrediction = lazy(() => import('./pages/SalesPrediction').then((m) => ({ default: m.SalesPrediction })));
const InventoryWorkspace = lazy(() => import('./pages/InventoryWorkspace').then((m) => ({ default: m.InventoryWorkspace })));
const MlInventoryDashboard = lazy(() => import('./pages/MlInventoryDashboard').then((m) => ({ default: m.MlInventoryDashboard })));
const CatalogOrdersAdmin = lazy(() => import('./pages/CatalogOrdersAdmin').then((m) => ({ default: m.CatalogOrdersAdmin })));
const DatasetsAndAi = lazy(() => import('./pages/DatasetsAndAi').then((m) => ({ default: m.DatasetsAndAi })));

const queryClient = new QueryClient();

function Shell({ user, onLogout }: { user: any; onLogout: () => void }) {
  const loc = useLocation();
  const isInvMgr = user.primaryRole === 'INVENTORY_MANAGER';

  const navItems = isInvMgr
    ? [
        { to: '/', label: 'Warehouse & FEFO Operations', icon: Boxes },
        { to: '/ml-inventory', label: 'ML Inventory Dashboard', icon: MapPin },
      ]
    : [
        { to: '/', label: 'Executive Overview', icon: LayoutDashboard },
        { to: '/ml-inventory', label: 'ML Inventory Dashboard', icon: MapPin },
        { to: '/sales', label: 'Sample Sales BI', icon: BarChart3 },
        { to: '/prediction', label: 'ML Sales Prediction', icon: BrainCircuit },
        { to: '/inventory', label: 'Inventory & FEFO', icon: Boxes },
        { to: '/commerce', label: 'Catalog, Orders & RBAC', icon: Package },
        { to: '/ai-datasets', label: 'AI Assistant & Datasets', icon: Sparkles },
      ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
      {/* Heritage Announcement Bar matching Customer Storefront */}
      <div className="bg-[#8B0000] px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-white sm:text-xs flex flex-wrap items-center justify-center gap-3">
        <span>
          <span className="font-semibold text-[#FFCB05]">RUCHI FOODLINE</span> &nbsp;|&nbsp;{' '}
          {isInvMgr ? 'FEFO Warehouse & Batch Control Console' : 'Admin BI & Supply Intelligence Console'}
        </span>
        <a
          href="http://localhost:3000"
          className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-[#FFCB05] hover:bg-white/25"
        >
          ← Storefront
        </a>
      </div>

      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#E5CEC0] bg-white p-5 flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-[#E5CEC0] pb-4 mb-5">
            <img
              src="/images/ruchi/ruchi-logo.webp"
              alt="Ruchi Foodline Logo"
              className="h-10 w-auto object-contain"
            />
            <div className="leading-tight">
              <div className="font-serif text-base font-bold text-[#8B0000]">Ruchi Foodline</div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#00572B]">
                {isInvMgr ? 'Warehouse & FEFO' : 'Admin & BI Portal'}
              </div>
            </div>
          </div>

          <nav className="space-y-1.5 flex-1">
            {navItems.map((item) => {
              const active = loc.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#8B0000] text-white shadow-sm'
                      : 'text-stone-700 hover:bg-[#F2EAE7] hover:text-[#8B0000]'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-[#E5CEC0] pt-4 mt-6 text-xs">
            <div className="font-semibold text-stone-900">{user.fullName}</div>
            <div className="text-[#00572B] text-[11px] font-semibold">{user.primaryRole}</div>
            <button
              onClick={onLogout}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#E5CEC0] bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-semibold text-[#8B0000] hover:bg-[#F2EAE7]"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </aside>

        <main className="flex-1 p-5 sm:p-8 overflow-y-auto">
          <Suspense fallback={<div className="p-8 text-sm text-stone-500">Loading workspace module...</div>}>
            <Routes>
              {isInvMgr ? (
                <>
                  <Route path="/ml-inventory" element={<MlInventoryDashboard />} />
                  <Route path="*" element={<InventoryWorkspace />} />
                </>
              ) : (
                <>
                  <Route path="/" element={<AdminOverview />} />
                  <Route path="/ml-inventory" element={<MlInventoryDashboard />} />
                  <Route path="/sales" element={<SalesIntelligence />} />
                  <Route path="/prediction" element={<SalesPrediction />} />
                  <Route path="/inventory" element={<InventoryWorkspace />} />
                  <Route path="/commerce" element={<CatalogOrdersAdmin />} />
                  <Route path="/ai-datasets" element={<DatasetsAndAi />} />
                </>
              )}
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function App() {
  const [user, setUser] = useState<any>(() => getAdminUser());
  const [email, setEmail] = useState('admin@ruchifoodline.demo');
  const [password, setPassword] = useState('Admin@1234');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const syncAuth = () => {
      const hasToken = Boolean(getAdminStorage('ruchi_admin_token') || getAdminStorage('ruchi_admin_refresh_token'));
      setUser(hasToken ? getAdminUser() : null);
    };
    window.addEventListener(ADMIN_AUTH_EVENT, syncAuth);
    window.addEventListener('storage', syncAuth);

    const hasToken = Boolean(getAdminStorage('ruchi_admin_token') || getAdminStorage('ruchi_admin_refresh_token'));
    if (!hasToken) {
      return () => {
        window.removeEventListener(ADMIN_AUTH_EVENT, syncAuth);
        window.removeEventListener('storage', syncAuth);
      };
    }
    apiFetch<any>('/auth/me')
      .then((me) => {
        if (!['ADMIN', 'INVENTORY_MANAGER'].includes(me.primaryRole)) {
          clearAdminSession();
          setUser(null);
          return;
        }
        setAdminSession({
          accessToken: getAdminStorage('ruchi_admin_token') || '',
          refreshToken: getAdminStorage('ruchi_admin_refresh_token') || undefined,
          user: me,
        });
        setUser(me);
      })
      .catch((error) => {
        if (error instanceof AdminApiError && (error.status === 401 || error.status === 403)) {
          clearAdminSession();
          setUser(null);
        }
      });

    return () => {
      window.removeEventListener(ADMIN_AUTH_EVENT, syncAuth);
      window.removeEventListener('storage', syncAuth);
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const res = await apiFetch<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!['ADMIN', 'INVENTORY_MANAGER'].includes(res.user.primaryRole)) {
        throw new Error('This portal requires ADMIN or INVENTORY_MANAGER role.');
      }
      setAdminSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
      setUser(res.user);
      signInWithEmailAndPassword(firebaseAuth, email, password).catch(() => {
        // Non-blocking Firebase session sync for Firestore admin tools
      });
    } catch (error: any) {
      setErr(error.message);
    }
  };

  const logout = async () => {
    const refreshToken = getAdminStorage('ruchi_admin_refresh_token');
    try {
      await signOut(firebaseAuth);
    } catch {
      // ignore
    }
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    } catch {
      // ignore
    }
    clearAdminSession();
    setUser(null);
  };

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F4]">
        <div className="bg-[#8B0000] px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-white sm:text-xs">
          <span className="font-semibold text-[#FFCB05]">RUCHI FOODLINE</span> &nbsp;|&nbsp; Admin BI &amp; Warehouse Operations Console
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E5CEC0] bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-[#E5CEC0] pb-4">
              <div className="flex items-center gap-2.5">
                <img src="/images/ruchi/ruchi-logo.webp" alt="Ruchi Foodline" className="h-10 w-auto object-contain" />
                <div>
                  <h1 className="font-serif text-xl font-bold text-[#8B0000]">Admin &amp; Inventory</h1>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#00572B]">Operations Portal</p>
                </div>
              </div>
              <img src="/images/ruchi/ruchi-50yr-badge.webp" alt="50 Years Heritage" className="h-9 w-auto object-contain" />
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => { setEmail('admin@ruchifoodline.demo'); setPassword('Admin@1234'); }}
                className="flex-1 rounded-full border border-[#E5CEC0] bg-[#F2EAE7] py-2 text-xs font-semibold text-[#8B0000] hover:border-[#8B0000]"
              >
                Demo Admin
              </button>
              <button
                type="button"
                onClick={() => { setEmail('inventory@ruchifoodline.demo'); setPassword('Inventory@1234'); }}
                className="flex-1 rounded-full border border-[#E5CEC0] bg-[#F2EAE7] py-2 text-xs font-semibold text-[#00572B] hover:border-[#00572B]"
              >
                Demo Inventory Mgr
              </button>
            </div>

            {err && <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{err}</div>}
            <form onSubmit={handleLogin} className="mt-4 space-y-3">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="w-full rounded-xl border border-[#E5CEC0] px-3.5 py-2.5 text-sm focus:border-[#8B0000] focus:outline-none" />
              <button className="w-full rounded-full bg-[#C81017] py-2.5 text-sm font-semibold text-white transition hover:bg-[#8B0000]">Sign In</button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Shell user={user} onLogout={logout} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
export default App;
