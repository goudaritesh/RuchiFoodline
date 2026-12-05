import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Boxes,
  Calendar,
  Clock,
  Cpu,
  MapPin,
  Package,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

type DashboardTab = 'trends' | 'alerts' | 'catalog';
type TemporalMode = 'date' | 'day' | 'time';

export function MlInventoryDashboard() {
  const [activeTab, setActiveTab] = useState<DashboardTab>('trends');
  const [temporalMode, setTemporalMode] = useState<TemporalMode>('date');
  const [selectedState, setSelectedState] = useState<string>('ALL');
  const [selectedCity, setSelectedCity] = useState<string>('ALL');
  const [healthFilter, setHealthFilter] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState<string>('');

  const qs = new URLSearchParams();
  if (selectedState !== 'ALL') qs.set('state', selectedState);
  if (selectedCity !== 'ALL') qs.set('city', selectedCity);

  const { data, isLoading, error } = useQuery({
    queryKey: ['ml-inventory-dashboard', selectedState, selectedCity],
    queryFn: () => apiFetch<any>(`/analytics/ml-inventory-dashboard?${qs.toString()}`),
  });

  const availableCities = useMemo(() => {
    const cities: Array<{ city: string; state: string; isRealWarehouse: boolean }> = data?.filters?.cities || [];
    if (selectedState === 'ALL') return cities;
    return cities.filter((c) => c.state === selectedState);
  }, [data, selectedState]);

  const filteredHealthRows = useMemo(() => {
    const rows: any[] = data?.forecastVsStock || [];
    if (healthFilter === 'ALL') return rows;
    return rows.filter((r) => r.healthStatus === healthFilter);
  }, [data, healthFilter]);

  const filteredCatalog = useMemo(() => {
    const list: any[] = data?.productCatalog || [];
    if (!catalogSearch.trim()) return list;
    const q = catalogSearch.toLowerCase();
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [data, catalogSearch]);

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      {/* Header & Provenance Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#00572B]">
            <Package className="h-4 w-4 text-[#8B0000]" />
            Geo-Temporal Demand &amp; Stockout Intelligence
          </div>
          <h1 className="mt-1 font-serif text-2xl font-bold text-[#8B0000] sm:text-3xl">
            ML-Powered Inventory Dashboard
          </h1>
          <p className="mt-1 text-xs text-stone-600">
            Monitor state- &amp; city-wise historical demand by date, day, and time; compare live stock vs. tomorrow&apos;s
            forecast; and act on stockout alerts.
          </p>
        </div>

        {/* State & City Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#E5CEC0] bg-white px-3 py-2 text-xs">
            <MapPin className="h-3.5 w-3.5 text-[#8B0000]" />
            <label htmlFor="ml-state-filter" className="font-semibold text-stone-600">
              State:
            </label>
            <select
              id="ml-state-filter"
              value={selectedState}
              onChange={(e) => {
                setSelectedState(e.target.value);
                setSelectedCity('ALL');
              }}
              className="bg-transparent font-semibold text-stone-900 focus:outline-none"
            >
              <option value="ALL">All States</option>
              {(data?.filters?.states || []).map((st: string) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[#E5CEC0] bg-white px-3 py-2 text-xs">
            <Boxes className="h-3.5 w-3.5 text-[#00572B]" />
            <label htmlFor="ml-city-filter" className="font-semibold text-stone-600">
              City:
            </label>
            <select
              id="ml-city-filter"
              value={selectedCity}
              onChange={(e) => setSelectedCity(e.target.value)}
              className="bg-transparent font-semibold text-stone-900 focus:outline-none"
            >
              <option value="ALL">All Cities</option>
              {availableCities.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city} ({c.state})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {data?.provenanceNotice && (
        <div className="rounded-2xl border border-[#E5CEC0] bg-[#F2EAE7] px-4 py-2.5 text-[11px] text-[#8B0000]">
          <strong>Data Provenance:</strong> {data.provenanceNotice}
        </div>
      )}

      {/* 4 Reference KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
          <div className="text-xs font-medium text-stone-500">Total Tracked SKUs</div>
          <div className="mt-2 font-serif text-3xl font-bold text-stone-900">{kpis?.totalTrackedSkus ?? '—'}</div>
          <div className="mt-1 text-[11px] text-stone-500">Active spice, pasta &amp; combo lines</div>
        </div>

        <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
          <div className="text-xs font-medium text-stone-500">Active Warehouses</div>
          <div className="mt-2 font-serif text-3xl font-bold text-stone-900">{kpis?.activeWarehouses ?? '—'}</div>
          <div className="mt-1 text-[11px] text-[#00572B] font-medium">
            Active warehouses stored in PostgreSQL
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
          <div className="text-xs font-medium text-stone-500">Last 30-Day Volume</div>
          <div className="mt-2 font-serif text-3xl font-bold text-[#8B0000]">
            {kpis?.last30DayVolume?.toLocaleString() ?? '—'}
          </div>
          <div className="mt-1 text-[11px] text-stone-500">
            Scope: {selectedCity !== 'ALL' ? selectedCity : selectedState !== 'ALL' ? selectedState : 'Pan-India'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5CEC0] bg-white p-5">
          <div className="text-xs font-medium text-stone-500">Inference Engine</div>
          <div className="mt-2 flex items-center gap-2.5">
            <span
              className={`inline-block h-4 w-4 rounded-full shadow-sm ${
                kpis?.inferenceOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span className="font-serif text-2xl font-bold text-stone-900">
              {kpis?.inferenceStatus || 'Checking...'}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11px] text-stone-500">
            <Cpu className="h-3 w-3 text-[#00572B]" /> FastAPI ML Demand Bridge
          </div>
        </div>
      </div>

      {/* 3 Sub-Navigation Tabs matching Reference Images */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5CEC0] pb-3">
        {[
          { id: 'trends', label: 'Business Trends (Date / Day / Time & Geo)', icon: TrendingUp },
          {
            id: 'alerts',
            label: `Predictive Inventory Alerts (${data?.alerts?.length ?? 0})`,
            icon: ShieldAlert,
          },
          { id: 'catalog', label: 'Product Catalog', icon: Package },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as DashboardTab)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
              activeTab === tab.id
                ? 'bg-[#8B0000] text-white shadow-sm'
                : 'border border-[#E5CEC0] bg-white text-stone-700 hover:bg-[#F2EAE7] hover:text-[#8B0000]'
            }`}
          >
            <tab.icon className="h-3.5 w-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid gap-4">
          <div className="h-80 animate-pulse rounded-2xl bg-[#F2EAE7]" />
          <div className="h-72 animate-pulse rounded-2xl bg-[#F2EAE7]" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          Failed to load ML Inventory Dashboard: {(error as Error).message}
        </div>
      ) : null}

      {/* TAB 1: BUSINESS TRENDS (DATE, DAY, TIME + STATE & CITY GRAPHS) */}
      {!isLoading && data && activeTab === 'trends' && (
        <div className="space-y-6">
          {/* Chart 1: Platform-Wide / Regional Historical Demand by Date, Day, or Time */}
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-stone-900">
                  {temporalMode === 'date'
                    ? 'Historical Demand Trend (30 Days — Date & Day)'
                    : temporalMode === 'day'
                      ? 'Day-of-Week Demand Distribution (Mon – Sun)'
                      : 'Time-of-Day Demand Curve (06:00 – 22:00)'}
                </h2>
                <p className="text-xs text-stone-500">
                  Active Geo Filter:{' '}
                  <strong className="text-[#8B0000]">
                    {selectedState === 'ALL' ? 'All States' : selectedState}
                    {selectedCity !== 'ALL' ? ` → ${selectedCity}` : ''}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 rounded-full border border-[#E5CEC0] bg-[#FAF8F4] p-1">
                <button
                  onClick={() => setTemporalMode('date')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    temporalMode === 'date' ? 'bg-[#8B0000] text-white' : 'text-stone-700 hover:text-[#8B0000]'
                  }`}
                >
                  <Calendar className="h-3 w-3" /> By Date (30d)
                </button>
                <button
                  onClick={() => setTemporalMode('day')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    temporalMode === 'day' ? 'bg-[#8B0000] text-white' : 'text-stone-700 hover:text-[#8B0000]'
                  }`}
                >
                  <TrendingUp className="h-3 w-3" /> By Day (Mon–Sun)
                </button>
                <button
                  onClick={() => setTemporalMode('time')}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    temporalMode === 'time' ? 'bg-[#8B0000] text-white' : 'text-stone-700 hover:text-[#8B0000]'
                  }`}
                >
                  <Clock className="h-3 w-3" /> By Time of Day
                </button>
              </div>
            </div>

            <div className="mt-5 h-72">
              <ResponsiveContainer width="100%" height="100%">
                {temporalMode === 'date' ? (
                  <LineChart data={data.demandByDate || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#57534E' }} interval={2} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="demandUnits"
                      name="Actual Order & Stock-Out Units"
                      stroke="#8B0000"
                      strokeWidth={2.5}
                      dot={{ r: 2.5, fill: '#8B0000' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                ) : temporalMode === 'day' ? (
                  <BarChart data={data.demandByDay || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#57534E' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="avgDemand" name="Avg Daily Demand (Units)" fill="#8B0000" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="totalDemand" name="30d Cumulative by Day" fill="#EA6020" radius={[6, 6, 0, 0]} />
                  </BarChart>
                ) : (
                  <AreaChart data={data.demandByTime || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                    <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#57534E' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                    <Tooltip
                      formatter={(val: any) => [`${val} units/hr`, 'Demand']}
                      labelFormatter={(label) => {
                        const slot = (data.demandByTime || []).find((t: any) => t.time === label);
                        return slot ? `${label} (${slot.period})` : label;
                      }}
                    />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="demandUnits"
                      name="Hourly Demand Units"
                      stroke="#8B0000"
                      fill="#F2EAE7"
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2 & 3: State-Wise & City-Wise Warehouse Location Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6">
              <h2 className="font-serif text-lg font-bold text-stone-900">
                State-Wise Demand &amp; Stock Distribution
              </h2>
              <p className="text-xs text-stone-500">Click a bar or use the State dropdown above to drill into cities</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byState || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                    <XAxis dataKey="state" tick={{ fontSize: 11, fill: '#57534E' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="demandVolume" name="Demand Volume" fill="#8B0000" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="liveStock" name="Warehouse Stock" fill="#00572B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6">
              <h2 className="font-serif text-lg font-bold text-stone-900">
                City-Wise Sales &amp; Stock by Warehouse Location
              </h2>
              <p className="text-xs text-stone-500">
                Live stock &amp; order demand grouped strictly by database warehouse/shipping city
              </p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byCity || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                    <XAxis dataKey="city" tick={{ fontSize: 11, fill: '#57534E' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="demandVolume" name="City Demand Volume" fill="#EA6020" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="liveStock" name="City Stock Units" fill="#00572B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PREDICTIVE INVENTORY ALERTS (IMAGES 3 & 4) */}
      {!isLoading && data && activeTab === 'alerts' && (
        <div className="space-y-6">
          {/* Tomorrow's Forecasted Demand vs Live Stock */}
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6">
            <h2 className="font-serif text-xl font-bold text-stone-900">
              Tomorrow&apos;s Forecasted Demand vs. Live Stock
            </h2>
            <p className="text-xs text-stone-500">
              Per-SKU comparison for{' '}
              <strong className="text-[#8B0000]">
                {selectedCity !== 'ALL'
                  ? `${selectedCity}, ${selectedState}`
                  : selectedState !== 'ALL'
                    ? selectedState
                    : 'All Tracked Cities & States'}
              </strong>
            </p>
            <div className="mt-4 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={(data.forecastVsStock || []).slice(0, 14)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5CEC0" />
                  <XAxis dataKey="name" tick={{ fontSize: 9, fill: '#57534E' }} interval={0} angle={-18} textAnchor="end" height={60} />
                  <YAxis tick={{ fontSize: 11, fill: '#57534E' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="currentStock" name="Current Stock" fill="#00572B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="predictedDemand" name="Predicted Demand" fill="#ED1C24" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Actionable Replenishment Alerts */}
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6 space-y-3">
            <h2 className="font-serif text-xl font-bold text-stone-900">Actionable Replenishment Alerts</h2>
            {!data.alerts?.length ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-[#00572B]">
                All filtered SKUs have healthy stock above tomorrow&apos;s forecasted demand.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.alerts.map((al: any, idx: number) => (
                  <div
                    key={`${al.sku}-${idx}`}
                    className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                      al.severity === 'URGENT_REORDER'
                        ? 'border-rose-300 bg-rose-50 text-[#8B0000]'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        al.severity === 'URGENT_REORDER' ? 'text-[#ED1C24]' : 'text-amber-600'
                      }`}
                    />
                    <span>{al.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Health Status Table */}
          <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-serif text-lg font-bold text-stone-900">Regional SKU Stock &amp; Health Status</h2>
              <div className="flex flex-wrap gap-1.5">
                {['ALL', 'STOCKOUT', 'LOW STOCK', 'SAFE'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setHealthFilter(st)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      healthFilter === st
                        ? 'bg-[#8B0000] text-white'
                        : 'border border-[#E5CEC0] bg-[#FAF8F4] text-stone-700 hover:text-[#8B0000]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5CEC0] text-left text-stone-500">
                  <th className="py-2.5 pr-3">SKU</th>
                  <th className="pr-3">Product Name</th>
                  <th className="pr-3">State</th>
                  <th className="pr-3">City</th>
                  <th className="pr-3 text-right">Current Stock</th>
                  <th className="pr-3 text-right">Predicted Demand</th>
                  <th>Health Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredHealthRows.map((row: any) => (
                  <tr key={`${row.sku}-${row.city}`} className="border-b border-stone-100">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-stone-600">{row.sku}</td>
                    <td className="pr-3 font-semibold text-stone-900">{row.name}</td>
                    <td className="pr-3 text-stone-600">{row.state}</td>
                    <td className="pr-3 font-medium text-[#00572B]">{row.city}</td>
                    <td className="pr-3 text-right font-bold">{row.currentStock}</td>
                    <td className="pr-3 text-right font-semibold text-[#8B0000]">{row.predictedDemand}</td>
                    <td>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          row.healthStatus === 'SAFE'
                            ? 'bg-emerald-50 text-[#00572B]'
                            : row.healthStatus === 'LOW STOCK'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-rose-50 text-[#ED1C24]'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            row.healthStatus === 'SAFE'
                              ? 'bg-emerald-500'
                              : row.healthStatus === 'LOW STOCK'
                                ? 'bg-amber-500'
                                : 'bg-[#ED1C24]'
                          }`}
                        />
                        {row.healthStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCT CATALOG SUMMARY (REFERENCE IMAGE 1 TAB 3) */}
      {!isLoading && data && activeTab === 'catalog' && (
        <div className="rounded-2xl border border-[#E5CEC0] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-xl font-bold text-stone-900">Tracked Ruchi Foodline Product Catalog</h2>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Filter by SKU, name, or category..."
                className="rounded-full border border-[#E5CEC0] bg-[#FAF8F4] py-1.5 pl-8 pr-4 text-xs focus:border-[#8B0000] focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5CEC0] text-left text-stone-500">
                  <th className="py-2">SKU</th>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Pack</th>
                  <th className="text-right">Retail Price</th>
                  <th className="text-right">Total Live Stock</th>
                  <th className="text-right">Reorder Threshold</th>
                </tr>
              </thead>
              <tbody>
                {filteredCatalog.map((p: any) => (
                  <tr key={p.id} className="border-b border-stone-100">
                    <td className="py-2.5 font-mono text-stone-600">{p.sku}</td>
                    <td className="font-semibold text-stone-900">{p.name}</td>
                    <td className="text-[#00572B] font-medium">{p.category}</td>
                    <td>{p.unitLabel}</td>
                    <td className="text-right font-semibold">₹{Number(p.basePrice).toFixed(2)}</td>
                    <td className="text-right font-bold text-[#8B0000]">{p.totalAvailableStock}</td>
                    <td className="text-right text-stone-600">{p.reorderLevel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
