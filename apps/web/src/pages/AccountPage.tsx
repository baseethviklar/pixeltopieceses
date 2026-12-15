import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  User, 
  LogOut,
  CheckCircle2, 
  ShieldCheck, 
  Mail, 
  Calendar, 
  ArrowRight, 
  Package, 
  Clock, 
  MapPin, 
  ExternalLink,
  Receipt,
  FileCheck2,
  Printer,
  Scissors,
  Truck,
  AlertOctagon,
  Check
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  options: {
    shape?: string;
    finish?: string;
    [key: string]: any;
  } | null;
  artworkFileId: string;
  backArtworkFileId?: string | null;
  preflightReport?: any;
}

interface OrderAddress {
  street: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
}

interface OrderStatusHistoryItem {
  id: string;
  fromStatus: string;
  toStatus: string;
  operatorEmail: string;
  notes?: string | null;
  createdAt: string;
}

interface CustomerOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  status: string;
  subtotal: number;
  shippingFee: number;
  taxAmount: number;
  grandTotal: number;
  shippingMethod: string;
  paymentMethod: string;
  paymentId?: string;
  trackingNumber?: string | null;
  carrier?: string | null;
  shippedAt?: string | null;
  createdAt: string;
  items: OrderItem[];
  address: OrderAddress | null;
  statusHistory?: OrderStatusHistoryItem[];
}

const PRODUCTION_STAGES = [
  { key: 'PRODUCTION_QUEUED', label: 'Order Placed', shortLabel: 'Queued', icon: Receipt },
  { key: 'PLATE_MAKING', label: 'Plate Making', shortLabel: 'CTP Plates', icon: FileCheck2 },
  { key: 'ON_PRESS', label: 'On Press', shortLabel: '4-Color Press', icon: Printer },
  { key: 'DIE_CUTTING', label: 'Die Cutting', shortLabel: 'Die-Cut', icon: Scissors },
  { key: 'READY_TO_SHIP', label: 'Ready to Ship', shortLabel: 'Packaged', icon: Package },
  { key: 'SHIPPED', label: 'Shipped', shortLabel: 'Dispatched', icon: Truck },
];

function getStageIndex(status: string): number {
  if (status === 'PENDING_PAYMENT') return 0;
  const idx = PRODUCTION_STAGES.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function PressroomTracker({ status, history }: { status: string; history?: OrderStatusHistoryItem[] }) {
  if (status === 'CANCELLED') {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 my-3 flex items-center gap-2.5 text-xs text-rose-800">
        <AlertOctagon className="w-4 h-4 text-rose-600 shrink-0" />
        <div>
          <span className="font-bold">Production Cancelled / Floor Halted</span>
          {history && history.length > 0 && history[history.length - 1].notes && (
            <span className="text-rose-700 ml-1 block text-[11px]">
              Reason: {history[history.length - 1].notes}
            </span>
          )}
        </div>
      </div>
    );
  }

  const currentIndex = getStageIndex(status);

  return (
    <div className="bg-gray-50/60 border border-gray-150 rounded-xl p-4 my-3.5">
      <div className="flex items-center justify-between mb-3 text-[11px] font-bold text-gray-700">
        <span className="flex items-center gap-1.5 text-emerald-900">
          <Printer className="w-3.5 h-3.5 text-emerald-700" />
          Heidelberg Pressroom Tracking
        </span>
        <span className="text-gray-500 font-medium">
          {status === 'SHIPPED'
            ? 'Completed (All 6 Stages Finished)'
            : `Stage ${currentIndex + 1} of ${PRODUCTION_STAGES.length}`}
        </span>
      </div>

      {/* Responsive Horizontal Step Tracker */}
      <div className="grid grid-cols-6 gap-1 sm:gap-2 relative">
        {PRODUCTION_STAGES.map((stage, idx) => {
          const isCompleted = idx < currentIndex || (idx === currentIndex && status === 'SHIPPED');
          const isCurrent = idx === currentIndex && status !== 'SHIPPED';
          const Icon = stage.icon;

          return (
            <div key={stage.key} className="flex flex-col items-center text-center">
              {/* Step Circle */}
              <div
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
                  isCompleted
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : isCurrent
                    ? 'bg-emerald-900 text-emerald-200 ring-4 ring-emerald-100 shadow-xs'
                    : 'bg-gray-100 text-gray-400 border border-gray-200'
                }`}
              >
                {isCompleted ? (
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                ) : (
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </div>

              {/* Label */}
              <span
                className={`mt-1.5 text-[9px] sm:text-[11px] font-bold tracking-tight block truncate w-full ${
                  isCurrent
                    ? 'text-emerald-900 font-extrabold'
                    : isCompleted
                    ? 'text-gray-800'
                    : 'text-gray-400'
                }`}
              >
                {stage.shortLabel}
              </span>
            </div>
          );
        })}
      </div>

      {/* Latest Audit / Workflow Update */}
      {history && history.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-gray-200/80 flex items-center justify-between text-[11px] text-gray-500 font-mono">
          <span className="flex items-center gap-1 truncate">
            <Clock className="w-3 h-3 text-emerald-700 shrink-0" />
            <span className="truncate">
              Latest: {history[history.length - 1].notes || `Status advanced to ${history[history.length - 1].toStatus}`}
            </span>
          </span>
          <span className="shrink-0 ml-2">
            {new Date(history[history.length - 1].createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      )}
    </div>
  );
}

export default function AccountPage() {
  const { customer, loading: authLoading, logout } = useAuth();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) {
      setOrdersLoading(false);
      return;
    }

    let isMounted = true;
    const fetchOrders = async () => {
      try {
        setOrdersLoading(true);
        const res = await fetch('/api/v1/orders/my-orders', {
          credentials: 'include',
        });

        if (!res.ok) {
          throw new Error(`Failed to fetch orders: HTTP ${res.status}`);
        }

        const data = await res.json();
        if (isMounted) {
          setOrders(data.orders || []);
          setOrdersError(null);
        }
      } catch (err: any) {
        console.error('Error fetching customer orders:', err);
        if (isMounted) {
          setOrdersError('Unable to load order history. Please try refreshing.');
        }
      } finally {
        if (isMounted) {
          setOrdersLoading(false);
        }
      }
    };

    fetchOrders();

    return () => {
      isMounted = false;
    };
  }, [customer]);

  if (authLoading) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4">
        <div className="bg-white p-8 rounded-2xl border border-gray-200 animate-pulse text-center">
          <div className="w-12 h-12 bg-gray-200 rounded-full mx-auto mb-4"></div>
          <div className="h-6 w-40 bg-gray-200 rounded mx-auto mb-2"></div>
          <div className="h-4 w-60 bg-gray-100 rounded mx-auto"></div>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="max-w-md mx-auto py-16 px-4">
        <div className="bg-white p-8 rounded-2xl border border-gray-200 text-center shadow-xs">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <User className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">Sign In Required</h1>
          <p className="text-xs text-gray-500 mb-6 leading-relaxed">
            Please log in to view your customer account dashboard, order history, and print files.
          </p>
          <div className="flex flex-col gap-2">
            <Link
              to="/login"
              className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-2.5 rounded-lg text-xs font-bold transition-colors"
            >
              Sign In to Account
            </Link>
            <Link to="/" className="text-xs font-semibold text-emerald-800 hover:underline py-1">
              Return to Catalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      {/* Account Header / Profile Summary */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-xs mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#173424] text-white flex items-center justify-center font-bold text-xl shadow-xs">
              {(customer.name?.[0] || customer.email[0]).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-gray-900 tracking-tight">
                  {customer.name || 'Commercial Print Customer'}
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wide">
                  {customer.role || 'CUSTOMER'}
                </span>
              </div>
              <p className="text-xs text-gray-500 flex items-center gap-1.5 mt-0.5">
                <Mail className="w-3.5 h-3.5 text-gray-400" />
                <span>{customer.email}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {customer.role === 'ADMIN' && (
              <Link
                to="/admin/production"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-colors shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Operator Queue</span>
              </Link>
            )}
            <button
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 hover:border-rose-200 text-xs font-semibold text-gray-600 hover:text-rose-700 hover:bg-rose-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {/* Profile Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 text-xs">
          <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 flex items-center gap-3">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <div>
              <span className="text-gray-400 block text-[10px] uppercase font-bold">Security Clearance</span>
              <span className="font-semibold text-gray-800 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                Verified Active Session
              </span>
            </div>
          </div>

          <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 flex items-center gap-3">
            <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
            <div>
              <span className="text-gray-400 block text-[10px] uppercase font-bold">Member Since</span>
              <span className="font-semibold text-gray-800">
                {new Date(customer.created_at).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
          </div>

          <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 flex items-center gap-3">
            <User className="w-4 h-4 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <span className="text-gray-400 block text-[10px] uppercase font-bold">Customer ID</span>
              <span className="font-mono text-gray-700 text-[10px] truncate block">{customer.id}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Commercial Orders Section */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs mb-8">
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-emerald-800" />
            <h2 className="text-base font-bold text-gray-900">Commercial Production Orders</h2>
          </div>
          <Link
            to="/visiting-cards"
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950 hover:underline"
          >
            <span>New Print Job</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="p-6">
          {ordersLoading ? (
            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="p-5 border border-gray-100 rounded-xl animate-pulse bg-gray-50/50">
                  <div className="h-4 bg-gray-200 rounded w-1/4 mb-3"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2 mb-2"></div>
                  <div className="h-3 bg-gray-100 rounded w-1/3"></div>
                </div>
              ))}
            </div>
          ) : ordersError ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {ordersError}
            </div>
          ) : orders.length === 0 ? (
            <div className="text-center py-12 px-4">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-800 flex items-center justify-center mx-auto mb-4 border border-emerald-100">
                <Receipt className="w-7 h-7" />
              </div>
              <h3 className="text-sm font-bold text-gray-900 mb-1">No Commercial Orders Yet</h3>
              <p className="text-xs text-gray-500 max-w-sm mx-auto mb-6 leading-relaxed">
                Place your first bulk visiting card order with high-precision Heidelberg offset printing, custom die-cut shapes, and direct factory pricing.
              </p>
              <Link
                to="/visiting-cards"
                className="inline-flex items-center gap-2 bg-[#173424] hover:bg-[#122b1d] text-white px-5 py-2.5 rounded-lg text-xs font-bold transition-colors shadow-xs"
              >
                <span>Browse Visiting Cards</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="border border-gray-200 rounded-xl overflow-hidden hover:border-emerald-700/50 transition-colors shadow-xs"
                >
                  {/* Order Header */}
                  <div className="bg-gray-50/80 px-5 py-3.5 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400 block">Order</span>
                        <span className="font-mono font-bold text-xs text-gray-900">{order.orderNumber}</span>
                      </div>
                      <div className="h-6 w-px bg-gray-200 hidden sm:block"></div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400 block">Date Placed</span>
                        <span className="text-xs font-medium text-gray-700">
                          {new Date(order.createdAt).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                      <div className="h-6 w-px bg-gray-200 hidden sm:block"></div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400 block">Total Amount</span>
                        <span className="text-xs font-bold text-gray-900 font-mono">
                          ₹{Number(order.grandTotal).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                          order.status === 'PRODUCTION_QUEUED'
                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                            : order.status === 'PLATE_MAKING'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : order.status === 'ON_PRESS'
                            ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                            : order.status === 'DIE_CUTTING'
                            ? 'bg-purple-50 text-purple-800 border border-purple-200'
                            : order.status === 'READY_TO_SHIP'
                            ? 'bg-teal-50 text-teal-800 border border-teal-200'
                            : order.status === 'SHIPPED'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  {/* Pressroom Workflow Progress Tracker */}
                  <div className="px-5 pt-1">
                    <PressroomTracker status={order.status} history={order.statusHistory} />
                  </div>

                  {/* Courier Dispatch Badge if Shipped */}
                  {order.status === 'SHIPPED' && order.trackingNumber && (
                    <div className="mx-5 mb-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                          <Truck className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-emerald-950 block">
                            Dispatched via {order.carrier || 'Logistics Carrier'}
                          </span>
                          <span className="font-mono text-emerald-800 text-[11px]">
                            Tracking / AWB: <strong>{order.trackingNumber}</strong>
                          </span>
                        </div>
                      </div>
                      {order.shippedAt && (
                        <span className="text-[11px] text-emerald-700 font-medium">
                          Shipped on {new Date(order.shippedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Order Items List */}
                  <div className="p-5 divide-y divide-gray-100">
                    {order.items.map((item) => (
                      <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <div className="w-12 h-12 rounded-lg bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                            <img
                              src={`/api/v1/uploads/${item.artworkFileId}`}
                              alt={item.productName}
                              className="w-full h-full object-contain p-0.5"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-gray-900">{item.productName}</h4>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              Quantity: <strong className="text-gray-700">{Number(item.quantity).toLocaleString()} units</strong> &bull; Shape:{' '}
                              <strong className="text-gray-700 capitalize">{item.options?.shape || 'standard'}</strong>
                              {item.options?.paper && (
                                <span> &bull; Paper: <strong className="text-gray-700">{item.options.paper}</strong></span>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 sm:justify-end">
                          <div className="text-right">
                            <span className="font-mono text-xs font-bold text-gray-900 block">
                              ₹{Number(item.totalPrice).toLocaleString()}
                            </span>
                            <span className="text-[10px] text-gray-400 font-mono block">
                              ₹{Number(item.unitPrice).toFixed(2)}/card
                            </span>
                          </div>

                          <a
                            href={`/api/v1/uploads/${item.artworkFileId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 p-1.5 rounded bg-emerald-50 hover:bg-emerald-100/80 transition-colors"
                            title="View High-Resolution Production Artwork"
                          >
                            <span>{item.backArtworkFileId ? 'Front' : 'Proof'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {item.backArtworkFileId && (
                            <a
                              href={`/api/v1/uploads/${item.backArtworkFileId}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 p-1.5 rounded bg-emerald-50 hover:bg-emerald-100/80 transition-colors"
                              title="View Back-Side Production Artwork"
                            >
                              <span>Back</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Order Footer / Shipping Destination */}
                  {order.address && (
                    <div className="bg-gray-50/50 px-5 py-2.5 border-t border-gray-100 text-[11px] text-gray-500 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                        <span>
                          Ship To: <strong className="text-gray-700">{order.address.city}, {order.address.state}</strong> ({order.address.pincode})
                        </span>
                      </div>
                      {order.paymentId && (
                        <div className="font-mono text-[10px] text-gray-400">
                          Ref: {order.paymentId}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
