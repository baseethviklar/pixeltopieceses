import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Printer,
  Layers,
  Scissors,
  Download,
  Search,
  RefreshCw,
  Clock,
  FileCheck,
  MapPin,
  User,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Eye,
  SlidersHorizontal,
  ChevronRight,
  Package,
  History,
  AlertOctagon,
  ArrowRight,
  Truck,
  Send,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileDown,
  FileText,
  CheckSquare,
  Square,
  X,
  Sparkles,
  Grid,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface PreflightReport {
  status: 'PASSED' | 'WARNING' | 'FAILED';
  dpi: number;
  isDpiValid: boolean;
  dimensions: { widthPx: number; heightPx: number };
  bleedCompliant: boolean;
  colorSpace: string;
  warnings: string[];
  errors: string[];
  inspectedAt: string;
}

interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: string | number;
  totalPrice: string | number;
  options: Record<string, any>;
  artworkFileId: string;
  backArtworkFileId?: string | null;
  printPdfFileId?: string | null;
  preflightReport?: PreflightReport | null;
}

interface OrderAddress {
  street: string;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
  gstin?: string | null;
}

interface OrderStatusHistoryItem {
  id: string;
  orderId: string;
  fromStatus: string;
  toStatus: string;
  operatorEmail: string;
  notes?: string | null;
  createdAt: string;
}

interface Order {
  id: string;
  orderNumber: string;
  customerId?: string | null;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  status: 'PENDING_PAYMENT' | 'PAID' | 'PREFLIGHT_PENDING' | 'PRODUCTION_QUEUED' | 'PLATE_MAKING' | 'ON_PRESS' | 'DIE_CUTTING' | 'READY_TO_SHIP' | 'SHIPPED' | 'CANCELLED';
  subtotal: string | number;
  shippingFee: string | number;
  taxAmount: string | number;
  grandTotal: string | number;
  shippingMethod: string;
  trackingNumber?: string | null;
  carrier?: string | null;
  shippedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  address?: OrderAddress | null;
  customer?: { id: string; name: string | null; email: string } | null;
  statusHistory?: OrderStatusHistoryItem[];
  allowedNextStates?: string[];
}

interface QueueStats {
  totalActive: number;
  byStatus: {
    PRODUCTION_QUEUED: number;
    PLATE_MAKING: number;
    ON_PRESS: number;
    DIE_CUTTING: number;
    READY_TO_SHIP?: number;
    SHIPPED?: number;
  };
  byShape: {
    standard: number;
    rounded: number;
    square: number;
  };
}

// Sequential progressive map
const PROGRESSIVE_NEXT_MAP: Record<string, { next: Order['status']; label: string; icon: string }> = {
  PRODUCTION_QUEUED: { next: 'PLATE_MAKING', label: 'Advance to CTP Plate Making', icon: 'FileCheck' },
  PLATE_MAKING: { next: 'ON_PRESS', label: 'Start Offset Press Run', icon: 'Printer' },
  ON_PRESS: { next: 'DIE_CUTTING', label: 'Move to Die-Cut & Trim', icon: 'Scissors' },
  DIE_CUTTING: { next: 'READY_TO_SHIP', label: 'Mark Ready for Dispatch', icon: 'Package' },
  READY_TO_SHIP: { next: 'SHIPPED', label: 'Dispatch & Ship Order', icon: 'Truck' },
};

export default function ProductionQueuePage() {
  const navigate = useNavigate();
  const { customer, loading: authLoading } = useAuth();

  // Page-scoped Theme State
  const [operatorTheme, setOperatorTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('pxp-operator-theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });

  const toggleOperatorTheme = () => {
    const next = operatorTheme === 'dark' ? 'light' : 'dark';
    setOperatorTheme(next);
    localStorage.setItem('pxp-operator-theme', next);
  };

  const isDark = operatorTheme === 'dark';

  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shapeFilter, setShapeFilter] = useState<'all' | 'standard' | 'rounded' | 'square'>('all');
  const [preflightFilter, setPreflightFilter] = useState<'all' | 'ready_warn' | 'fail'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedInspectorId, setExpandedInspectorId] = useState<string | null>(null);
  const [activeTimelineOrderId, setActiveTimelineOrderId] = useState<string | null>(null);
  const [orderTimelines, setOrderTimelines] = useState<Record<string, OrderStatusHistoryItem[]>>({});
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [haltModalOrderId, setHaltModalOrderId] = useState<string | null>(null);
  const [haltNotes, setHaltNotes] = useState('');
  const [dispatchModalOrderId, setDispatchModalOrderId] = useState<string | null>(null);
  const [selectedCarrier, setSelectedCarrier] = useState<string>('Blue Dart');
  const [trackingNumberInput, setTrackingNumberInput] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');

  // Imposition Planner State
  const [isImpositionOpen, setIsImpositionOpen] = useState(false);
  const [impositionProfile, setImpositionProfile] = useState<'SM74_HALF' | 'CD102_FULL'>('SM74_HALF');
  const [impositionSubstrate, setImpositionSubstrate] = useState<string>('all');
  const [selectedImpositionOrderIds, setSelectedImpositionOrderIds] = useState<string[]>([]);
  const [impositionResult, setImpositionResult] = useState<any | null>(null);
  const [impositionLoading, setImpositionLoading] = useState(false);
  const [impositionError, setImpositionError] = useState<string | null>(null);
  const [batchAdvancing, setBatchAdvancing] = useState(false);
  const [impositionZoom, setImpositionZoom] = useState<number>(100);

  // Derive unique substrates from active queue orders
  const availableSubstrates = useMemo(() => {
    const subs = new Set<string>();
    orders.forEach((o) => {
      o.items.forEach((it) => {
        if (it.options?.gsm) subs.add(String(it.options.gsm));
        else if (it.options?.paper) {
          const p = String(it.options.paper).toLowerCase();
          if (p.includes('350')) subs.add('350 GSM Artboard');
          else if (p.includes('100')) subs.add('100 GSM Bond');
          else if (p.includes('120')) subs.add('120 GSM Executive Bond');
          else if (p.includes('130')) subs.add('130 GSM Gloss Art');
          else if (p.includes('170')) subs.add('170 GSM Matte Art');
          else subs.add(String(it.options.paper));
        } else {
          subs.add('350 GSM Artboard');
        }
      });
    });
    return Array.from(subs);
  }, [orders]);

  const fetchImposition = async (
    profile: 'SM74_HALF' | 'CD102_FULL',
    substrate: string,
    orderIds?: string[]
  ) => {
    setImpositionLoading(true);
    setImpositionError(null);
    try {
      const res = await fetch('/api/v1/admin/production/imposition/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sheetProfile: profile,
          substrate: substrate === 'all' ? undefined : substrate,
          orderIds: orderIds && orderIds.length > 0 ? orderIds : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setImpositionResult(data);
      } else {
        setImpositionError(data.error || 'Failed to calculate imposition layout');
      }
    } catch (err: any) {
      setImpositionError(err.message || 'Network error fetching imposition');
    } finally {
      setImpositionLoading(false);
    }
  };

  const openImpositionPlanner = () => {
    setIsImpositionOpen(true);
    setImpositionError(null);
    const candidateIds = orders
      .filter((o) => o.status === 'PRODUCTION_QUEUED' || o.status === 'PLATE_MAKING')
      .map((o) => o.id);
    setSelectedImpositionOrderIds(candidateIds);
    fetchImposition(impositionProfile, impositionSubstrate, candidateIds);
  };

  const handleBatchAdvance = async () => {
    if (!impositionResult?.ordersIncluded || impositionResult.ordersIncluded.length === 0) return;
    setBatchAdvancing(true);
    try {
      const res = await fetch('/api/v1/admin/production/imposition/batch-advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          orderIds: impositionResult.ordersIncluded,
          targetStatus: 'PLATE_MAKING',
        }),
      });
      if (res.ok) {
        await fetchQueue(true);
        fetchImposition(impositionProfile, impositionSubstrate);
      }
    } catch (err) {
      console.error('Batch advance error:', err);
    } finally {
      setBatchAdvancing(false);
    }
  };

  const handleExportSvg = () => {
    if (!impositionResult?.svgLayout) return;
    const blob = new Blob([impositionResult.svgLayout], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heidelberg-${impositionProfile.toLowerCase()}-imposition-${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 1. Admin Guard: Redirect non-admins to /login with unauthorized message
  useEffect(() => {
    if (!authLoading) {
      if (!customer) {
        navigate('/login', {
          replace: true,
          state: {
            unauthorized: true,
            from: '/admin/production',
            message: 'Heidelberg Operator clearance required. Please sign in with an Admin account.',
          },
        });
      } else if (customer.role !== 'ADMIN') {
        navigate('/login', {
          replace: true,
          state: {
            unauthorized: true,
            from: '/admin/production',
            message: `Access denied. Account ${customer.email} lacks operator clearance (Role: ${customer.role || 'CUSTOMER'}).`,
          },
        });
      }
    }
  }, [customer, authLoading, navigate]);

  // 2. Fetch Production Queue from API
  const fetchQueue = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMessage(null);

    try {
      let url = '/api/v1/admin/production/queue';
      const params = new URLSearchParams();

      if (shapeFilter !== 'all') {
        params.append('shape', shapeFilter);
      }

      if (statusFilter !== 'ACTIVE') {
        params.append('status', statusFilter);
      }

      if (params.toString()) {
        url += `?${params.toString()}`;
      }

      const res = await fetch(url, {
        credentials: 'include',
      });

      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
        if (data.queueStats) {
          setStats(data.queueStats);
        }
        setLastSyncTime(new Date().toLocaleTimeString());
      } else if (res.status === 401 || res.status === 403) {
        navigate('/login', {
          replace: true,
          state: {
            unauthorized: true,
            from: '/admin/production',
            message: 'Admin session expired or unauthorized. Please re-authenticate.',
          },
        });
      }
    } catch (err) {
      console.error('Failed to fetch production queue:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (customer && customer.role === 'ADMIN') {
      fetchQueue();
    }
  }, [customer, shapeFilter, statusFilter]);

  // 3. Status Transition Handler (State Machine Enforced)
  const handleUpdateStatus = async (orderId: string, newStatus: Order['status'], notes?: string) => {
    setUpdatingOrderId(orderId);
    setErrorMessage(null);

    try {
      const res = await fetch(`/api/v1/admin/production/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status: newStatus, notes }),
      });

      const data = await res.json();

      if (res.ok) {
        // Update local order state with returned order
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: newStatus, allowedNextStates: data.allowedNextStates } : o))
        );
        // If timeline drawer is currently open for this order, refresh its timeline
        if (activeTimelineOrderId === orderId) {
          fetchOrderTimeline(orderId);
        }
        setHaltModalOrderId(null);
        setHaltNotes('');
        fetchQueue(true);
      } else {
        setErrorMessage(data.error || 'State transition rejected by pressroom rules');
      }
    } catch (err) {
      console.error('Failed to update status:', err);
      setErrorMessage('Network or server error while updating order status');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // 4. Action button click handler: Handles progressive advance or opens dispatch modal
  const handleProgressiveAction = (order: Order) => {
    if (order.status === 'READY_TO_SHIP') {
      setDispatchModalOrderId(order.id);
      setSelectedCarrier('Blue Dart');
      setTrackingNumberInput('');
      setDispatchNotes('');
      setDispatchError(null);
      return;
    }
    const progressiveNext = PROGRESSIVE_NEXT_MAP[order.status];
    if (progressiveNext) {
      handleUpdateStatus(order.id, progressiveNext.next);
    }
  };

  // 5. Dispatch / Shipping Submission
  const handleDispatchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchModalOrderId) return;
    if (!trackingNumberInput.trim()) {
      setDispatchError('Tracking number / AWB is required');
      return;
    }
    setIsDispatching(true);
    setDispatchError(null);

    try {
      const res = await fetch(`/api/v1/admin/production/orders/${dispatchModalOrderId}/ship`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          carrier: selectedCarrier,
          trackingNumber: trackingNumberInput.trim(),
          notes: dispatchNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === dispatchModalOrderId
              ? {
                  ...o,
                  status: 'SHIPPED',
                  carrier: data.order.carrier,
                  trackingNumber: data.order.trackingNumber,
                  shippedAt: data.order.shippedAt,
                  allowedNextStates: [],
                }
              : o
          )
        );
        if (activeTimelineOrderId === dispatchModalOrderId) {
          fetchOrderTimeline(dispatchModalOrderId);
        }
        setDispatchModalOrderId(null);
        setTrackingNumberInput('');
        setDispatchNotes('');
        fetchQueue(true);
      } else {
        setDispatchError(data.error || 'Failed to dispatch order');
      }
    } catch (err) {
      console.error('Dispatch error:', err);
      setDispatchError('Network or server error during order dispatch');
    } finally {
      setIsDispatching(false);
    }
  };

  // 6. Fetch Floor Audit Timeline for a specific order
  const fetchOrderTimeline = async (orderId: string) => {
    setTimelineLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/production/orders/${orderId}/timeline`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setOrderTimelines((prev) => ({ ...prev, [orderId]: data.timeline || [] }));
      }
    } catch (err) {
      console.error('Failed to fetch timeline:', err);
    } finally {
      setTimelineLoading(false);
    }
  };

  const toggleTimeline = (orderId: string) => {
    if (activeTimelineOrderId === orderId) {
      setActiveTimelineOrderId(null);
    } else {
      setActiveTimelineOrderId(orderId);
      fetchOrderTimeline(orderId);
    }
  };

  // Helper: Derive preflight category
  const getItemPreflightStatus = (item: OrderItem): 'READY' | 'WARNING' | 'FAIL' | 'PENDING' => {
    if (!item.preflightReport) return 'PENDING';
    if (item.preflightReport.status === 'FAILED') return 'FAIL';
    if (item.preflightReport.status === 'WARNING') return 'WARNING';
    if (item.preflightReport.status === 'PASSED') return 'READY';
    return 'PENDING';
  };

  // 7. In-Memory Filtered Orders (Preflight & Search)
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Preflight filter
      if (preflightFilter !== 'all') {
        const itemStatuses = order.items.map(getItemPreflightStatus);
        if (preflightFilter === 'ready_warn') {
          const hasReadyOrWarn = itemStatuses.some((st) => st === 'READY' || st === 'WARNING');
          if (!hasReadyOrWarn) return false;
        } else if (preflightFilter === 'fail') {
          const hasFail = itemStatuses.some((st) => st === 'FAIL');
          if (!hasFail) return false;
        }
      }

      // Search query filter
      if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase().trim();
        const matchesNumber = order.orderNumber.toLowerCase().includes(query);
        const matchesCustomer = order.customerName.toLowerCase().includes(query);
        const matchesCity = order.address?.city.toLowerCase().includes(query);
        const matchesEmail = order.customerEmail.toLowerCase().includes(query);
        return matchesNumber || matchesCustomer || matchesCity || matchesEmail;
      }

      return true;
    });
  }, [orders, preflightFilter, searchQuery]);

  if (authLoading || (!customer && loading)) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center bg-gray-50">
        <div className="w-10 h-10 border-3 border-emerald-800 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-bold text-gray-700 tracking-wider uppercase">
          Verifying Heidelberg Pressroom Clearance...
        </p>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen font-sans pb-24 transition-colors duration-200 ${
        isDark ? 'bg-[#050B14] text-gray-100' : 'bg-slate-100 text-slate-900'
      }`}
    >
      {/* Top Banner: Industrial Heidelberg Pressroom Header */}
      <div
        className={`border-b transition-colors duration-200 ${
          isDark ? 'bg-[#081020] border-[#16223B] shadow-xl' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 p-0.5 shadow-lg shadow-emerald-900/40 flex items-center justify-center">
                <div
                  className={`w-full h-full rounded-[10px] flex items-center justify-center ${
                    isDark ? 'bg-slate-950' : 'bg-emerald-950'
                  }`}
                >
                  <Printer className="w-6 h-6 text-emerald-400" />
                </div>
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Heidelberg Pressroom — Production Queue
                  </h1>
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 tracking-wider uppercase">
                    Live Feed
                  </span>
                </div>
                <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Sequential State Machine Enforcement, CTP Plate Imposition &amp; Floor Action Audit Trail
                </p>
              </div>
            </div>

            {/* Quick Action / Sync Info + Theme Toggle */}
            <div className="flex items-center gap-3">
              {lastSyncTime && (
                <div className={`text-[11px] flex items-center gap-1.5 font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Synced {lastSyncTime}</span>
                </div>
              )}

              {/* Imposition Planner Button */}
              <button
                id="open-imposition-btn"
                onClick={openImpositionPlanner}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all shadow-xs border ${
                  isDark
                    ? 'bg-indigo-950/80 hover:bg-indigo-900 border-indigo-700/80 text-indigo-300 hover:text-white'
                    : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                }`}
                title="Open Gang-Run Heidelberg Sheet Planner"
              >
                <Grid className="w-3.5 h-3.5 text-indigo-400" />
                <span>Imposition Planner</span>
              </button>

              {/* Refresh Queue Button */}
              <button
                onClick={() => fetchQueue(true)}
                disabled={refreshing}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-50 shadow-xs border ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200 hover:border-slate-600'
                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-400'
                }`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-emerald-400' : isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                <span>Refresh Queue</span>
              </button>

              {/* Page-Scoped Theme Toggle Button */}
              <button
                onClick={toggleOperatorTheme}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold tracking-wide transition-all border ${
                  operatorTheme === 'dark'
                    ? 'bg-[#131F37] hover:bg-[#1C2C4E] text-amber-300 border-[#22355E]'
                    : 'bg-white hover:bg-gray-100 text-gray-800 border-gray-300 shadow-sm'
                }`}
                title="Toggle Operator Pressroom Theme"
              >
                {operatorTheme === 'dark' ? (
                  <>
                    <svg className="w-4 h-4 text-amber-400 fill-current" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <span>Light View</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 text-indigo-600 fill-current" viewBox="0 0 20 20">
                      <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                    </svg>
                    <span>Dark View</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Real-time Status Badges Grid */}
          <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
            <div
              className={`rounded-xl p-3.5 flex items-center justify-between border transition-colors ${
                isDark ? 'bg-[#0B132B] border-[#1C2541] text-white' : 'bg-white border-slate-200 text-slate-900 shadow-sm'
              }`}
            >
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Production Queued
                </p>
                <p className="text-xl font-black text-blue-500 mt-0.5">
                  {stats?.byStatus.PRODUCTION_QUEUED ?? orders.filter((o) => o.status === 'PRODUCTION_QUEUED').length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
                <Layers className="w-4 h-4" />
              </div>
            </div>

            <div
              className={`rounded-xl p-3.5 flex items-center justify-between border transition-colors ${
                isDark ? 'bg-[#0B132B] border-[#1C2541] text-white' : 'bg-white border-slate-200 text-slate-900 shadow-sm'
              }`}
            >
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Plate Making (CTP)
                </p>
                <p className="text-xl font-black text-amber-500 mt-0.5">
                  {stats?.byStatus.PLATE_MAKING ?? orders.filter((o) => o.status === 'PLATE_MAKING').length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
                <FileCheck className="w-4 h-4" />
              </div>
            </div>

            <div
              className={`rounded-xl p-3.5 flex items-center justify-between border transition-colors ${
                isDark ? 'bg-[#0B132B] border-[#1C2541] text-white' : 'bg-white border-slate-200 text-slate-900 shadow-sm'
              }`}
            >
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  On Offset Press
                </p>
                <p className="text-xl font-black text-indigo-500 mt-0.5">
                  {stats?.byStatus.ON_PRESS ?? orders.filter((o) => o.status === 'ON_PRESS').length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-500">
                <Printer className="w-4 h-4" />
              </div>
            </div>

            <div
              className={`rounded-xl p-3.5 flex items-center justify-between border transition-colors ${
                isDark ? 'bg-[#0B132B] border-[#1C2541] text-white' : 'bg-white border-slate-200 text-slate-900 shadow-sm'
              }`}
            >
              <div>
                <p className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Die-Cut &amp; Trim
                </p>
                <p className="text-xl font-black text-purple-500 mt-0.5">
                  {stats?.byStatus.DIE_CUTTING ?? orders.filter((o) => o.status === 'DIE_CUTTING').length}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-500">
                <Scissors className="w-4 h-4" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {/* Error Alert Banner if transition is rejected */}
        {errorMessage && (
          <div className="mb-6 p-4 bg-rose-950/80 border border-rose-700/80 rounded-2xl flex items-start gap-3 text-xs text-rose-300 shadow-lg animate-fade-in">
            <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold text-white mb-0.5">State Machine Validation Error</p>
              <p>{errorMessage}</p>
            </div>
            <button
              onClick={() => setErrorMessage(null)}
              className="text-rose-400 hover:text-white text-xs font-bold px-2 py-1 rounded bg-rose-900/50"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filter Controls Card */}
        <div
          className={`rounded-2xl p-4 sm:p-5 mb-8 border transition-colors ${
            isDark ? 'bg-[#081020] border-[#16223B]' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            {/* Shape Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
              <span
                className={`text-[11px] font-bold uppercase tracking-wider mr-2 shrink-0 flex items-center gap-1 ${
                  isDark ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                Shape:
              </span>
              <button
                onClick={() => setShapeFilter('all')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  shapeFilter === 'all'
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-900/50'
                    : isDark
                    ? 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-850 border border-slate-800'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                All Shapes
              </button>
              <button
                onClick={() => setShapeFilter('standard')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  shapeFilter === 'standard'
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-900/50'
                    : isDark
                    ? 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-850 border border-slate-800'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                Standard Cut {stats?.byShape.standard !== undefined && `(${stats.byShape.standard})`}
              </button>
              <button
                onClick={() => setShapeFilter('rounded')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  shapeFilter === 'rounded'
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-900/50'
                    : isDark
                    ? 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-850 border border-slate-800'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                Rounded Corners {stats?.byShape.rounded !== undefined && `(${stats.byShape.rounded})`}
              </button>
              <button
                onClick={() => setShapeFilter('square')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 ${
                  shapeFilter === 'square'
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-900/50'
                    : isDark
                    ? 'bg-slate-900 text-slate-400 hover:text-slate-200 hover:bg-slate-850 border border-slate-800'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                Square Format {stats?.byShape.square !== undefined && `(${stats.byShape.square})`}
              </button>
            </div>

            {/* Status Filter, Preflight Filter & Search */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Status Selector */}
              <div className="flex items-center gap-1.5">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Status:
                </span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`text-xs font-bold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-emerald-500 border transition-colors ${
                    isDark
                      ? 'bg-[#050B14] border-[#1C2541] text-gray-200'
                      : 'bg-slate-50 border-slate-300 text-slate-800'
                  }`}
                >
                  <option value="ACTIVE">All Active Pipeline</option>
                  <option value="PRODUCTION_QUEUED">Queued</option>
                  <option value="PLATE_MAKING">Plate Making</option>
                  <option value="ON_PRESS">On Press</option>
                  <option value="DIE_CUTTING">Die Cutting</option>
                  <option value="READY_TO_SHIP">Ready to Ship</option>
                  <option value="SHIPPED">Shipped</option>
                  <option value="ALL">All States</option>
                </select>
              </div>

              {/* Preflight Filter */}
              <div
                className={`flex items-center gap-1 p-1 rounded-lg border text-xs transition-colors ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <button
                  onClick={() => setPreflightFilter('all')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    preflightFilter === 'all'
                      ? isDark
                        ? 'bg-slate-800 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All Pre-Flight
                </button>
                <button
                  onClick={() => setPreflightFilter('ready_warn')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    preflightFilter === 'ready_warn'
                      ? isDark
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-xs'
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Passed / Warning
                </button>
                <button
                  onClick={() => setPreflightFilter('fail')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                    preflightFilter === 'fail'
                      ? isDark
                        ? 'bg-rose-950 text-rose-300 border border-rose-800/60'
                        : 'bg-rose-100 text-rose-800 border border-rose-300 shadow-xs'
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Failed
                </button>
              </div>

              {/* Search Box */}
              <div className="relative min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Order #, Customer..."
                  className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 border transition-colors ${
                    isDark
                      ? 'bg-[#050B14] border-[#1C2541] text-gray-200 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-800 placeholder-slate-400'
                  }`}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Orders Queue Section */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-center">
            <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mb-3" />
            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Loading Heidelberg Production Queue...
            </p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div
            className={`rounded-2xl p-12 text-center border transition-colors ${
              isDark ? 'bg-[#081020] border-[#16223B] text-gray-400' : 'bg-white border-slate-200 text-slate-500 shadow-sm'
            }`}
          >
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 border ${
                isDark ? 'bg-slate-900 border-slate-800 text-slate-500' : 'bg-slate-100 border-slate-200 text-slate-400'
              }`}
            >
              <Package className="w-7 h-7" />
            </div>
            <h3 className={`text-base font-bold mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              No Orders in Production Queue
            </h3>
            <p className={`text-xs max-w-sm mx-auto mb-6 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              There are currently no print jobs matching selected criteria.
            </p>
            <button
              onClick={() => {
                setShapeFilter('all');
                setPreflightFilter('all');
                setStatusFilter('ACTIVE');
                setSearchQuery('');
              }}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors border ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
              }`}
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className={`flex items-center justify-between text-xs px-1 font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              <span>Displaying {filteredOrders.length} print jobs (FIFO Priority)</span>
              <span>Sorted by Queue Timestamp (Oldest First)</span>
            </div>

            {filteredOrders.map((order, index) => {
              const formattedDate = new Date(order.createdAt).toLocaleString('en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              });

              const isUpdating = updatingOrderId === order.id;
              const isTimelineOpen = activeTimelineOrderId === order.id;
              const timeline = orderTimelines[order.id] || order.statusHistory || [];
              const progressiveNext = PROGRESSIVE_NEXT_MAP[order.status];
              const isTerminal = order.status === 'SHIPPED' || order.status === 'CANCELLED';

              return (
                <div
                  key={order.id}
                  className={`rounded-2xl p-5 border transition-all duration-150 ${
                    isDark
                      ? 'bg-[#0B132B] border-[#1C2541] text-gray-100 hover:border-slate-700'
                      : 'bg-white border-slate-200 text-slate-900 shadow-sm hover:border-slate-300'
                  }`}
                >
                  {/* Order Card Header */}
                  <div
                    className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b ${
                      isDark ? 'border-slate-850' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        className={`text-xs font-mono font-bold px-2 py-1 rounded border ${
                          isDark ? 'bg-slate-900 text-slate-400 border-slate-800' : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        #{index + 1} FIFO
                      </span>
                      <span className={`text-base font-extrabold tracking-tight font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {order.orderNumber}
                      </span>

                      {/* Status Badge */}
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide uppercase ${
                          order.status === 'PRODUCTION_QUEUED'
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                            : order.status === 'PLATE_MAKING'
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            : order.status === 'ON_PRESS'
                            ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                            : order.status === 'DIE_CUTTING'
                            ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                            : order.status === 'READY_TO_SHIP'
                            ? 'bg-teal-500/20 text-teal-400 border border-teal-500/30'
                            : order.status === 'SHIPPED'
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                        {order.status.replace(/_/g, ' ')}
                      </span>

                      {/* Courier Tracking Badge if Shipped */}
                      {order.status === 'SHIPPED' && order.trackingNumber && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border ${
                            isDark
                              ? 'bg-emerald-950/80 border-emerald-700/80 text-emerald-300'
                              : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>
                            {order.carrier || 'Logistics'}: <strong>{order.trackingNumber}</strong>
                          </span>
                        </span>
                      )}

                      <span className={`text-xs font-mono ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                        Queued: {formattedDate}
                      </span>
                    </div>

                    {/* Operator State Controls (Guided Progressive Action + Audit Log) */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Guided Next Stage / Dispatch Button */}
                      {!isTerminal && progressiveNext && (
                        <button
                          disabled={isUpdating || isDispatching}
                          onClick={() => handleProgressiveAction(order)}
                          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs hover:shadow-emerald-900/30 disabled:opacity-50"
                        >
                          {isUpdating && updatingOrderId === order.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : order.status === 'READY_TO_SHIP' ? (
                            <Truck className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowRight className="w-3.5 h-3.5" />
                          )}
                          <span>{progressiveNext.label}</span>
                        </button>
                      )}

                      {/* Emergency Halt Button */}
                      {!isTerminal && (
                        <button
                          disabled={isUpdating || isDispatching}
                          onClick={() => setHaltModalOrderId(order.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800/60 text-rose-300 text-xs font-bold transition-colors disabled:opacity-50"
                          title="Emergency halt & cancel job"
                        >
                          <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
                          <span>Halt Job</span>
                        </button>
                      )}

                      {/* Floor Audit Log Toggle */}
                      <button
                        onClick={() => toggleTimeline(order.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          isTimelineOpen
                            ? isDark
                              ? 'bg-slate-800 text-emerald-300 border-emerald-500/50 shadow-xs'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-xs'
                            : isDark
                            ? 'bg-slate-900 hover:bg-slate-850 text-slate-300 border-slate-750'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <History className="w-3.5 h-3.5 text-slate-400" />
                        <span>Audit Log</span>
                      </button>
                    </div>
                  </div>

                  {/* Order Customer & Delivery Destination Bar */}
                  <div
                    className={`grid grid-cols-1 md:grid-cols-2 gap-4 py-3 text-xs border-b -mx-5 px-5 my-1 transition-colors ${
                      isDark ? 'border-slate-850/60 bg-slate-900/30 text-slate-300' : 'border-slate-100 bg-slate-50/70 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{order.customerName}</span>
                      <span className="text-slate-400">&bull;</span>
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>{order.customerEmail}</span>
                      <span className="text-slate-400">&bull;</span>
                      <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>{order.customerPhone}</span>
                    </div>
                    <div className="flex items-center gap-2 md:justify-end">
                      <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>
                        Destination: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{order.address?.city || 'Bangalore'}</strong>
                        {order.address?.state ? `, ${order.address.state}` : ''} ({order.address?.pincode || '560100'})
                      </span>
                      {order.address?.gstin && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            isDark ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          GSTIN: {order.address.gstin}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Floor Audit Log Timeline Drawer */}
                  {isTimelineOpen && (
                    <div
                      className={`my-3 p-4 rounded-xl border transition-colors ${
                        isDark ? 'bg-slate-900/90 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className={`flex items-center justify-between pb-3 mb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                        <div className="flex items-center gap-2">
                          <History className="w-4 h-4 text-emerald-500" />
                          <h5 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            Floor Audit Log &amp; State Machine History &bull; {order.orderNumber}
                          </h5>
                        </div>
                        {timelineLoading && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-400">
                            <RefreshCw className="w-3 h-3 animate-spin text-emerald-500" />
                            <span>Syncing audit events...</span>
                          </div>
                        )}
                      </div>

                      {timeline.length === 0 ? (
                        <p className="text-xs text-slate-500 italic py-2">No previous transitions logged.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {timeline.map((evt, idx) => (
                            <div
                              key={evt.id || idx}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg text-xs font-mono border ${
                                isDark ? 'bg-slate-950/60 border-slate-850' : 'bg-white border-slate-200 shadow-xs'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-slate-400 font-bold">#{idx + 1}</span>
                                <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{evt.fromStatus}</span>
                                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="font-bold text-emerald-500">{evt.toStatus}</span>
                                {evt.notes && (
                                  <span
                                    className={`px-2 py-0.5 rounded text-[11px] font-sans border ${
                                      isDark ? 'text-slate-300 bg-slate-900 border-slate-800' : 'text-slate-700 bg-slate-100 border-slate-200'
                                    }`}
                                  >
                                    "{evt.notes}"
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                                <span>
                                  Op: <strong className={isDark ? 'text-slate-300' : 'text-slate-700'}>{evt.operatorEmail}</strong>
                                </span>
                                <span>{new Date(evt.createdAt).toLocaleString('en-IN', { timeStyle: 'short', dateStyle: 'short' })}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Items List */}
                  <div className="mt-3 space-y-3">
                    {order.items.map((item) => {
                      const shape = (item.options?.shape || item.options?.dieCut || 'standard').toLowerCase();
                      const preflightStatus = getItemPreflightStatus(item);
                      const isInspectorOpen = expandedInspectorId === item.id;
                      const artworkUrl = `/api/v1/uploads/${item.artworkFileId}`;

                      return (
                        <div
                          key={item.id}
                          className={`rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 border transition-colors ${
                            isDark ? 'bg-slate-900/80 border-slate-850' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          {/* Left: Thumbnail & Specs */}
                          <div className="flex items-start sm:items-center gap-4">
                            {/* Artwork Proof Thumbnail */}
                            <div className="relative group shrink-0">
                              <div
                                className={`w-16 h-16 rounded-lg overflow-hidden flex items-center justify-center border ${
                                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                                }`}
                              >
                                <img
                                  src={artworkUrl}
                                  alt="Artwork proof"
                                  className="w-full h-full object-contain p-1"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display = 'none';
                                  }}
                                />
                              </div>
                              <a
                                href={artworkUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="absolute inset-0 bg-slate-950/70 opacity-0 group-hover:opacity-100 flex items-center justify-center rounded-lg transition-opacity text-emerald-400"
                                title="View Proof Fullscreen"
                              >
                                <Eye className="w-5 h-5" />
                              </a>
                            </div>

                            {/* Specifications */}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{item.productName}</h4>
                                <span className="text-xs font-mono font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                                  {Number(item.quantity).toLocaleString()} Units
                                </span>
                                <span className={`text-xs font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                  ₹{Number(item.totalPrice).toLocaleString()}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                                <span
                                  className={`capitalize px-2 py-0.5 rounded font-medium ${
                                    isDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-200/80 text-slate-700'
                                  }`}
                                >
                                  Shape: <strong>{shape}</strong>
                                </span>
                                {item.options?.paper && (
                                  <span
                                    className={`capitalize px-2 py-0.5 rounded font-medium ${
                                      isDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-200/80 text-slate-700'
                                    }`}
                                  >
                                    Substrate: {item.options.paper}
                                  </span>
                                )}
                                {item.options?.lamination && (
                                  <span
                                    className={`capitalize px-2 py-0.5 rounded font-medium ${
                                      isDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-200/80 text-slate-700'
                                    }`}
                                  >
                                    Finish: {item.options.lamination}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right: Pre-Flight Badge & CTP Download Actions */}
                          <div className="flex flex-wrap items-center gap-3 md:justify-end">
                            {/* Preflight Badge */}
                            {preflightStatus === 'READY' && (
                              <div
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-xs border ${
                                  isDark
                                    ? 'bg-emerald-950/80 border-emerald-700/80 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                }`}
                              >
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                <span>300 DPI - READY</span>
                              </div>
                            )}

                            {preflightStatus === 'WARNING' && (
                              <div
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-xs border ${
                                  isDark
                                    ? 'bg-amber-950/80 border-amber-700/80 text-amber-300'
                                    : 'bg-amber-50 border-amber-300 text-amber-800'
                                }`}
                              >
                                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                <span>300 DPI - RGB WARNING</span>
                              </div>
                            )}

                            {preflightStatus === 'FAIL' && (
                              <div
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-xs border ${
                                  isDark
                                    ? 'bg-rose-950/80 border-rose-700/80 text-rose-300'
                                    : 'bg-rose-50 border-rose-300 text-rose-800'
                                }`}
                              >
                                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                                <span>FAIL (&lt; 300 DPI)</span>
                              </div>
                            )}

                            {preflightStatus === 'PENDING' && (
                              <div
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border ${
                                  isDark ? 'bg-slate-800 border-slate-700 text-slate-400' : 'bg-slate-200 border-slate-300 text-slate-600'
                                }`}
                              >
                                <span>Pre-Flight Pending</span>
                              </div>
                            )}

                            {/* Download Hi-Res for CTP Button */}
                            <a
                              href={artworkUrl}
                              download={`PXP_CTP_${order.orderNumber}_${item.id}.png`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs hover:shadow-emerald-900/30 transition-all"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{item.backArtworkFileId ? 'Front CTP PNG' : 'Download Hi-Res for CTP'}</span>
                            </a>

                            {item.backArtworkFileId && (
                              <a
                                href={`/api/v1/uploads/${item.backArtworkFileId}`}
                                download={`PXP_CTP_${order.orderNumber}_${item.id}_BACK.png`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-xs hover:shadow-emerald-900/30 transition-all"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Back CTP PNG</span>
                              </a>
                            )}

                            {/* Download Print-Ready PDF Button */}
                            <a
                              href={`/api/v1/admin/production/orders/${order.id}/items/${item.id}/pdf`}
                              download={`PXP_PRINT_${order.orderNumber}_${item.id}.pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-all ${
                                isDark
                                  ? 'bg-blue-600 hover:bg-blue-500 text-white hover:shadow-blue-900/30'
                                  : 'bg-blue-700 hover:bg-blue-600 text-white hover:shadow-blue-200'
                              }`}
                              title="Download Press-Ready CMYK PDF with bleed, slug, densitometer & crop marks"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Print PDF</span>
                            </a>

                            {/* Preflight Details Toggle Button */}
                            {item.preflightReport && (
                              <button
                                onClick={() => setExpandedInspectorId(isInspectorOpen ? null : item.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1 ${
                                  isDark
                                    ? 'bg-slate-800 hover:bg-slate-750 text-slate-300 border-slate-750'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300 shadow-xs'
                                }`}
                              >
                                <span>Specs</span>
                                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isInspectorOpen ? 'rotate-90' : ''}`} />
                              </button>
                            )}
                          </div>

                          {/* Expanded Preflight Report Drawer */}
                          {isInspectorOpen && item.preflightReport && (
                            <div
                              className={`w-full mt-3 pt-3 border-t text-xs rounded-lg p-3 font-mono border ${
                                isDark
                                  ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                                  : 'bg-white border-slate-200 text-slate-800 shadow-xs'
                              }`}
                            >
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                  <span className="text-slate-400 block text-[10px] uppercase">Effective DPI</span>
                                  <strong className={item.preflightReport.dpi >= 300 ? 'text-emerald-500' : 'text-rose-500'}>
                                    {item.preflightReport.dpi} DPI (Target: 300)
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block text-[10px] uppercase">Pixel Canvas</span>
                                  <strong>
                                    {item.preflightReport.dimensions.widthPx} &times; {item.preflightReport.dimensions.heightPx} px
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block text-[10px] uppercase">Trim + 3mm Bleed</span>
                                  <strong className={item.preflightReport.bleedCompliant ? 'text-emerald-500' : 'text-amber-500'}>
                                    {item.preflightReport.bleedCompliant ? 'Compliant (3mm margins)' : 'Non-Compliant'}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block text-[10px] uppercase">Color Profile</span>
                                  <strong className={item.preflightReport.colorSpace.toUpperCase() === 'CMYK' ? 'text-emerald-500' : 'text-amber-500'}>
                                    {item.preflightReport.colorSpace.toUpperCase()}
                                  </strong>
                                </div>
                              </div>

                              {item.preflightReport.warnings.length > 0 && (
                                <div className="mt-2 text-amber-500 text-[11px] flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Warning: {item.preflightReport.warnings.join('; ')}</span>
                                </div>
                              )}
                              {item.preflightReport.errors.length > 0 && (
                                <div className="mt-1 text-rose-500 text-[11px] flex items-center gap-1.5">
                                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>Errors: {item.preflightReport.errors.join('; ')}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Emergency Halt Job Modal */}
      {haltModalOrderId && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 ${
            isDark ? 'bg-slate-950/80' : 'bg-slate-900/60'
          }`}
        >
          <div
            className={`border rounded-2xl max-w-md w-full p-6 shadow-2xl animate-scale-up ${
              isDark ? 'bg-slate-900 border-slate-750 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-rose-950/80 border border-rose-800/80 text-rose-400 flex items-center justify-center mb-4">
              <AlertOctagon className="w-6 h-6" />
            </div>
            <h3 className={`text-base font-bold mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Confirm Emergency Floor Halt
            </h3>
            <p className={`text-xs mb-4 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              This action immediately terminates production for this job and marks the order as <strong>CANCELLED</strong>. This event will be permanently recorded in the floor audit log.
            </p>

            <div className="mb-4">
              <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Floor Reason / Incident Notes:
              </label>
              <textarea
                rows={3}
                value={haltNotes}
                onChange={(e) => setHaltNotes(e.target.value)}
                placeholder="e.g. Critical plate misalignment, customer requested cancellation..."
                className={`w-full px-3 py-2 text-xs rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 border ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-600'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => {
                  setHaltModalOrderId(null);
                  setHaltNotes('');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                  isDark ? 'bg-slate-800 hover:bg-slate-750 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Cancel
              </button>
              <button
                disabled={updatingOrderId === haltModalOrderId}
                onClick={() => handleUpdateStatus(haltModalOrderId, 'CANCELLED', haltNotes || 'Emergency floor halt')}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors shadow-xs"
              >
                Confirm Floor Halt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Carrier Dispatch & Shipping Fulfillment Modal */}
      {dispatchModalOrderId && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 ${
            isDark ? 'bg-slate-950/80' : 'bg-slate-900/60'
          }`}
        >
          <div
            className={`border rounded-2xl max-w-md w-full p-6 shadow-2xl animate-scale-up ${
              isDark ? 'bg-slate-900 border-slate-750 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 text-emerald-400 flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Carrier Dispatch &amp; Fulfillment
                </h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Record AWB Tracking &amp; Dispatch Mailhog Email
                </p>
              </div>
            </div>

            {dispatchError && (
              <div className="mb-4 p-3 bg-rose-950/80 border border-rose-700 rounded-xl text-xs text-rose-300">
                {dispatchError}
              </div>
            )}

            <form onSubmit={handleDispatchOrder} className="space-y-4">
              <div>
                <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Logistics Carrier
                </label>
                <select
                  value={selectedCarrier}
                  onChange={(e) => setSelectedCarrier(e.target.value)}
                  className={`w-full rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 border ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-200'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Blue Dart">Blue Dart Express</option>
                  <option value="Delhivery">Delhivery Surface/Air</option>
                  <option value="DTDC">DTDC Express</option>
                  <option value="Speed Post">India Post - Speed Post</option>
                  <option value="Bluedart Apex Cargo">Blue Dart Apex Cargo</option>
                </select>
              </div>

              <div>
                <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Tracking Number / AWB <span className="text-emerald-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={trackingNumberInput}
                  onChange={(e) => setTrackingNumberInput(e.target.value)}
                  placeholder="e.g. BDX-9988776655 or DEL-44332211"
                  className={`w-full rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono border ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-600'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <div>
                <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Fulfillment / Packing Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  placeholder="e.g. Packed in moisture-resistant corrugated box with corner guards."
                  className={`w-full rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 border ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-600'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <div className={`flex items-center justify-end gap-2 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => {
                    setDispatchModalOrderId(null);
                    setDispatchError(null);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                    isDark ? 'bg-slate-800 hover:bg-slate-750 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDispatching}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-xs disabled:opacity-50"
                >
                  {isDispatching ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Dispatch &amp; Notify Customer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Heidelberg Sheet Gang-Run Imposition Modal */}
      {isImpositionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className={`w-full max-w-7xl max-h-[94vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden transition-colors ${
              isDark ? 'bg-[#0B132B] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between px-6 py-4 border-b ${isDark ? 'border-slate-800 bg-[#0F1B3B]' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
                  <Grid className="w-5 h-5 text-indigo-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black tracking-tight">Gang-Run Heidelberg Sheet Planner</h2>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 uppercase tracking-widest font-mono">
                      CTP Layout Engine
                    </span>
                  </div>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Bounding grid optimization, Polar guillotine crop marks &amp; CMYK registration targets
                  </p>
                </div>
              </div>

              {/* Header Right: Profile Selector & Close */}
              <div className="flex items-center gap-3">
                {/* Press Profile Segmented Control */}
                <div className={`flex rounded-lg p-1 border text-xs font-bold ${isDark ? 'bg-slate-900/90 border-slate-700' : 'bg-slate-100 border-slate-300'}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setImpositionProfile('SM74_HALF');
                      fetchImposition('SM74_HALF', impositionSubstrate, selectedImpositionOrderIds);
                    }}
                    className={`px-3 py-1.5 rounded-md transition-all ${
                      impositionProfile === 'SM74_HALF'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    SM 74 Half (736.6 × 508mm)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImpositionProfile('CD102_FULL');
                      fetchImposition('CD102_FULL', impositionSubstrate, selectedImpositionOrderIds);
                    }}
                    className={`px-3 py-1.5 rounded-md transition-all ${
                      impositionProfile === 'CD102_FULL'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    CD 102 Full (1020 × 720mm)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsImpositionOpen(false)}
                  className={`p-2 rounded-lg transition-colors ${
                    isDark ? 'hover:bg-slate-800 text-slate-400 hover:text-white' : 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                  }`}
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body: 2 Columns */}
            <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
              {/* Left Column (4 cols): Substrate Filter, Metrics & Order Selection */}
              <div className={`lg:col-span-4 border-r flex flex-col overflow-y-auto p-5 gap-5 ${
                isDark ? 'border-slate-800 bg-[#090F21]' : 'border-slate-200 bg-slate-50/50'
              }`}>
                {/* Substrate Selector */}
                <div>
                  <label className={`block text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Target Substrate (GSM Matrix)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setImpositionSubstrate('all');
                        fetchImposition(impositionProfile, 'all', selectedImpositionOrderIds);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                        impositionSubstrate === 'all'
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                          : isDark ? 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      All GSM Substrates
                    </button>
                    {availableSubstrates.map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setImpositionSubstrate(sub);
                          fetchImposition(impositionProfile, sub, selectedImpositionOrderIds);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                          impositionSubstrate === sub
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                            : isDark ? 'bg-slate-900 text-slate-400 border-slate-700 hover:border-slate-500' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Sheet Efficiency Metrics */}
                {impositionResult && (
                  <div className={`p-4 rounded-xl border ${
                    isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                  }`}>
                    <div className="flex items-center justify-between mb-3">
                      <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Layout Efficiency
                      </span>
                      <span className="font-mono text-sm font-black text-emerald-400">
                        {impositionResult.sheetEfficiencyPercent}%
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2 rounded-full bg-slate-700 overflow-hidden mb-3">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, impositionResult.sheetEfficiencyPercent)}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className={`p-2 rounded-lg ${isDark ? 'bg-slate-800/80' : 'bg-slate-100'}`}>
                        <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Capacity</div>
                        <div className="font-mono font-bold text-sm text-indigo-400">
                          {impositionResult.totalUpCount}-up
                        </div>
                      </div>
                      <div className={`p-2 rounded-lg ${isDark ? 'bg-slate-800/80' : 'bg-slate-100'}`}>
                        <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Utilized</div>
                        <div className="font-mono font-bold text-sm text-emerald-400">
                          {impositionResult.utilizedSlots} / {impositionResult.totalUpCount}
                        </div>
                      </div>
                      <div className={`p-2 rounded-lg ${isDark ? 'bg-slate-800/80' : 'bg-slate-100'}`}>
                        <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Grid</div>
                        <div className="font-mono font-bold text-sm text-amber-400">
                          {impositionResult.grid?.columns} × {impositionResult.grid?.rows}
                        </div>
                      </div>
                    </div>

                    <div className={`mt-3 pt-3 border-t text-[11px] flex justify-between ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                      <span>Sheet: {impositionResult.sheetDimensions?.widthMm} × {impositionResult.sheetDimensions?.heightMm}mm</span>
                      <span>Gripper: {impositionResult.margins?.gripperMm}mm lead</span>
                    </div>
                  </div>
                )}

                {/* Candidate Orders List */}
                <div className="flex-1 flex flex-col min-h-[220px]">
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Select Queued Items ({selectedImpositionOrderIds.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const eligible = orders.filter((o) => o.status === 'PRODUCTION_QUEUED' || o.status === 'PLATE_MAKING');
                        if (selectedImpositionOrderIds.length === eligible.length) {
                          setSelectedImpositionOrderIds([]);
                          fetchImposition(impositionProfile, impositionSubstrate, []);
                        } else {
                          const allIds = eligible.map((o) => o.id);
                          setSelectedImpositionOrderIds(allIds);
                          fetchImposition(impositionProfile, impositionSubstrate, allIds);
                        }
                      }}
                      className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 transition-colors"
                    >
                      {selectedImpositionOrderIds.length === orders.filter((o) => o.status === 'PRODUCTION_QUEUED' || o.status === 'PLATE_MAKING').length
                        ? 'Deselect All'
                        : 'Select All'}
                    </button>
                  </div>

                  <div className="space-y-2 overflow-y-auto max-h-56 pr-1">
                    {orders
                      .filter((o) => o.status === 'PRODUCTION_QUEUED' || o.status === 'PLATE_MAKING')
                      .map((o) => {
                        const isSelected = selectedImpositionOrderIds.includes(o.id);
                        const isPlaced = impositionResult?.ordersIncluded?.includes(o.id);
                        return (
                          <div
                            key={o.id}
                            onClick={() => {
                              const next = isSelected
                                ? selectedImpositionOrderIds.filter((id) => id !== o.id)
                                : [...selectedImpositionOrderIds, o.id];
                              setSelectedImpositionOrderIds(next);
                              fetchImposition(impositionProfile, impositionSubstrate, next);
                            }}
                            className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex items-start gap-2.5 ${
                              isSelected
                                ? isDark
                                  ? 'bg-indigo-950/40 border-indigo-700/70 text-slate-100'
                                  : 'bg-indigo-50/70 border-indigo-300 text-indigo-950'
                                : isDark
                                ? 'bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <div className="mt-0.5">
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-indigo-400" />
                              ) : (
                                <Square className={`w-4 h-4 ${isDark ? 'text-slate-600' : 'text-slate-400'}`} />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono font-bold">{o.orderNumber}</span>
                                {isPlaced && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                    Placed
                                  </span>
                                )}
                              </div>
                              <div className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {o.customerName} &bull; {o.items?.[0]?.productName || 'Custom Print'}
                              </div>
                              <div className="flex items-center gap-2 mt-1 text-[10px]">
                                <span className="font-mono text-amber-400">Qty: {o.items?.[0]?.quantity || 1}</span>
                                <span className={`px-1.5 py-0.5 rounded border ${isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'}`}>
                                  {o.items?.[0]?.options?.gsm || '350 GSM'}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Batch Action Buttons */}
                <div className={`pt-4 border-t space-y-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <button
                    type="button"
                    disabled={impositionLoading || !impositionResult?.ordersIncluded?.length || batchAdvancing}
                    onClick={handleBatchAdvance}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-40"
                  >
                    {batchAdvancing ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>Advance Forme to CTP Plate Making ({impositionResult?.ordersIncluded?.length || 0})</span>
                  </button>

                  <button
                    type="button"
                    disabled={!impositionResult?.svgLayout}
                    onClick={handleExportSvg}
                    className={`w-full py-2 px-3 rounded-lg border font-bold text-xs flex items-center justify-center gap-2 transition-all ${
                      isDark
                        ? 'bg-slate-800 hover:bg-slate-750 text-slate-200 border-slate-700'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300 shadow-xs'
                    }`}
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Export Vector SVG Forme</span>
                  </button>
                </div>
              </div>

              {/* Right Column (8 cols): Interactive Sheet Previewer */}
              <div className={`lg:col-span-8 flex flex-col overflow-hidden ${
                isDark ? 'bg-[#060A17]' : 'bg-slate-100'
              }`}>
                {/* Preview Toolbar */}
                <div className={`flex items-center justify-between px-4 py-2.5 border-b ${
                  isDark ? 'border-slate-800/80 bg-[#0B132B]/60' : 'border-slate-200 bg-white'
                }`}>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-indigo-400 font-mono">
                      {impositionProfile === 'SM74_HALF' ? 'HEIDELBERG SPEEDMASTER 74 (HALF SHEET)' : 'HEIDELBERG SPEEDMASTER CD 102 (FULL SHEET)'}
                    </span>
                    <span className={`text-[11px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>&bull;</span>
                    <span className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Printable: {impositionResult?.printableDimensions?.widthMm || 0} × {impositionResult?.printableDimensions?.heightMm || 0} mm
                    </span>
                  </div>

                  {/* Zoom Controls */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setImpositionZoom((prev) => Math.max(50, prev - 15))}
                      className={`p-1.5 rounded-lg border transition-colors ${
                        isDark ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className={`px-2 text-xs font-mono font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {impositionZoom}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setImpositionZoom((prev) => Math.min(200, prev + 15))}
                      className={`p-1.5 rounded-lg border transition-colors ${
                        isDark ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImpositionZoom(100)}
                      className={`p-1.5 rounded-lg border transition-colors ${
                        isDark ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Reset Zoom"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* SVG Visualizer Area */}
                <div className="flex-1 overflow-auto p-6 flex items-center justify-center relative select-none">
                  {impositionLoading ? (
                    <div className="flex flex-col items-center gap-3 text-indigo-400">
                      <RefreshCw className="w-8 h-8 animate-spin" />
                      <span className="text-xs font-mono uppercase tracking-wider">Calculating Imposition Geometry...</span>
                    </div>
                  ) : impositionError ? (
                    <div className="flex flex-col items-center gap-2 p-6 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 max-w-md text-center">
                      <AlertTriangle className="w-6 h-6" />
                      <span className="text-xs font-bold">{impositionError}</span>
                      <button
                        type="button"
                        onClick={() => fetchImposition(impositionProfile, impositionSubstrate, selectedImpositionOrderIds)}
                        className="mt-2 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors"
                      >
                        Retry Layout
                      </button>
                    </div>
                  ) : impositionResult?.svgLayout ? (
                    <div
                      className="transition-transform duration-150 origin-center max-w-full flex items-center justify-center p-4 rounded-xl shadow-2xl bg-white/95"
                      style={{ transform: `scale(${impositionZoom / 100})` }}
                      dangerouslySetInnerHTML={{ __html: impositionResult.svgLayout }}
                    />
                  ) : (
                    <div className="text-center text-xs text-slate-500">
                      No imposition layout calculated yet.
                    </div>
                  )}
                </div>

                {/* Footer Legend Bar */}
                <div className={`px-5 py-2.5 border-t flex flex-wrap items-center justify-between text-[11px] ${
                  isDark ? 'border-slate-800 bg-[#0B132B] text-slate-400' : 'border-slate-200 bg-white text-slate-600'
                }`}>
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                      15mm Lead Gripper Edge
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs border border-red-500 inline-block" />
                      5mm Guillotine Crop Marks
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-cyan-400 inline-block" />
                      CMYK Calibration Densitometer Strip
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full border border-slate-400 inline-block" />
                      Concentric Crosshair Registration
                    </span>
                  </div>
                  <div className="font-mono text-[10px] text-slate-500">
                    Calculated: {impositionResult?.generatedAt ? new Date(impositionResult.generatedAt).toLocaleTimeString() : 'Ready'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
