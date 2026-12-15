import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { 
  CheckCircle2, 
  Printer, 
  Truck, 
  ArrowRight, 
  FileText, 
  ExternalLink, 
  ShieldCheck, 
  Loader2, 
  AlertCircle,
  Building2
} from 'lucide-react';

interface OrderDetail {
  id: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  status: string;
  subtotal: number;
  shippingFee: number;
  taxAmount: number;
  grandTotal: number;
  shippingMethod: string;
  paymentId?: string;
  createdAt: string;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    options: Record<string, string>;
    artworkFileId: string;
    backArtworkFileId?: string | null;
  }>;
  address?: {
    street: string;
    landmark?: string;
    city: string;
    state: string;
    pincode: string;
    gstin?: string;
  } | null;
}

export default function OrderConfirmedPage() {
  const { id, orderId: routeOrderId } = useParams<{ id?: string; orderId?: string }>();
  const orderId = id || routeOrderId;

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Order Confirmed | PixelToPieces Commercial Press';
    if (!orderId) return;

    let isMounted = true;
    const fetchOrder = async () => {
      try {
        const res = await fetch(`/api/v1/orders/${orderId}`);
        if (!res.ok) {
          throw new Error('Order not found');
        }
        const data = await res.json();
        if (isMounted) {
          setOrder(data);
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || 'Failed to retrieve order details');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchOrder();
    return () => {
      isMounted = false;
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto py-24 px-4 text-center">
        <div className="inline-flex items-center gap-3 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs">
          <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
          <span className="text-sm font-semibold text-gray-700">Loading order receipt...</span>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-md mx-auto py-24 px-4 text-center">
        <div className="bg-white p-8 rounded-3xl border border-gray-200 shadow-xs">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-gray-900 mb-2">Order Not Found</h1>
          <p className="text-xs text-gray-500 mb-6">
            {error || 'Unable to locate the specified order reference.'}
          </p>
          <Link
            to="/visiting-cards"
            className="bg-[#173424] hover:bg-[#122b1d] text-white text-xs font-bold py-2.5 px-5 rounded-xl transition-colors inline-block"
          >
            Return to Catalog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-12 px-4 sm:px-6 lg:px-8">
      {/* Success Header Card */}
      <div className="bg-white rounded-3xl border border-gray-200 p-8 sm:p-12 text-center shadow-xs mb-8 relative overflow-hidden">
        <div className="w-20 h-20 bg-emerald-100 text-emerald-800 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-inner border border-emerald-200">
          <CheckCircle2 className="w-10 h-10 text-emerald-700" />
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-full mb-3">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Payment Verified &bull; Production Queued
        </span>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-2">
          Order Confirmed!
        </h1>
        <p className="text-xs sm:text-sm text-gray-500 max-w-lg mx-auto leading-relaxed mb-6">
          Thank you for choosing PixelToPieces Commercial Press. An official tax invoice and confirmation receipt has been dispatched to <span className="font-semibold text-gray-900">{order.customerEmail}</span>.
        </p>

        {/* Quick Order Info Bar */}
        <div className="inline-grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8 bg-gray-50 p-4 sm:p-6 rounded-2xl border border-gray-200 text-left text-xs">
          <div>
            <span className="text-[10px] uppercase font-bold text-gray-400 block">Order Number</span>
            <span className="font-mono font-bold text-gray-900 text-sm">{order.orderNumber}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-gray-400 block">Date Placed</span>
            <span className="font-semibold text-gray-800">{new Date(order.createdAt).toLocaleDateString()}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-gray-400 block">Amount Paid</span>
            <span className="font-bold text-emerald-800 font-mono text-sm">&#8377;{order.grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-gray-400 block">Transaction Ref</span>
            <span className="font-mono text-gray-700 truncate block max-w-[120px]">{order.paymentId || 'Verified'}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        {/* Left: Items Breakdown */}
        <div className="md:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-gray-900 tracking-tight border-b border-gray-100 pb-3">
              Production Run Items ({order.items.length})
            </h2>

            <div className="divide-y divide-gray-100">
              {order.items.map((item) => (
                <div key={item.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">{item.productName}</h3>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md">
                        Shape: {item.options.shape ? item.options.shape.charAt(0).toUpperCase() + item.options.shape.slice(1) : 'Standard'}
                      </span>
                      <span className="text-[11px] text-gray-500 font-medium">
                        {item.quantity.toLocaleString()} units &bull; &#8377;{item.unitPrice.toFixed(2)}/card
                      </span>
                    </div>
                    <div className="mt-2 text-[11px] text-gray-500 flex flex-wrap items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Artwork ID: {item.artworkFileId.substring(0, 16)}...</span>
                      <a 
                        href={`/api/v1/uploads/${item.artworkFileId}`} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-0.5 ml-1"
                      >
                        {item.backArtworkFileId ? 'Inspect Front' : 'Inspect Proof'} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      {item.backArtworkFileId && (
                        <a
                          href={`/api/v1/uploads/${item.backArtworkFileId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-0.5 ml-2"
                        >
                          Inspect Back <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="text-right font-mono font-bold text-sm text-gray-900">
                    &#8377;{item.totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Heidelberg Facility Notice */}
          <div className="p-5 bg-gradient-to-r from-emerald-950 to-[#173424] text-white rounded-2xl shadow-sm flex items-start gap-4">
            <div className="p-2.5 bg-white/10 rounded-xl">
              <Printer className="w-6 h-6 text-emerald-400" />
            </div>
            <div className="text-xs space-y-1">
              <h4 className="font-bold text-sm text-emerald-200">Heidelberg Press Schedule Active</h4>
              <p className="text-emerald-100/80 leading-relaxed">
                Your CMYK 300 DPI proofs are being sent to pre-flight imaging. Plates will be created on our Heidelberg Speedmaster press at our Bangalore production hub.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Summary & Address */}
        <div className="md:col-span-4 space-y-6">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-gray-900 tracking-tight border-b border-gray-100 pb-3">
              Receipt &amp; Taxes
            </h2>

            <div className="space-y-2.5 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-bold text-gray-900 font-mono">&#8377;{order.subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping ({order.shippingMethod}):</span>
                <span className="font-semibold text-gray-800 font-mono">&#8377;{order.shippingFee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (18%):</span>
                <span className="font-medium text-gray-800 font-mono">&#8377;{order.taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="border-t border-gray-200 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-bold text-gray-900">Total Paid:</span>
                <span className="text-xl font-extrabold text-emerald-800 font-mono tracking-tight">
                  &#8377;{order.grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {order.address && (
              <div className="pt-4 border-t border-gray-100 text-xs">
                <span className="font-bold text-gray-900 block mb-1.5 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Delivery Address</span>
                </span>
                <p className="text-gray-600 leading-relaxed">
                  {order.address.street}
                  {order.address.landmark && `, ${order.address.landmark}`}
                  <br />
                  {order.address.city}, {order.address.state} - {order.address.pincode}
                </p>
                {order.address.gstin && (
                  <div className="mt-2 flex items-center gap-1 text-[11px] text-gray-500 font-mono">
                    <Building2 className="w-3 h-3 text-emerald-700" />
                    <span>GSTIN: {order.address.gstin}</span>
                  </div>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-gray-100 space-y-2">
              <Link
                to="/account"
                className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-3 px-4 rounded-xl font-bold text-xs transition-colors flex items-center justify-center gap-2"
              >
                <span>View Account Orders</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/visiting-cards"
                className="w-full block text-center py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 transition-colors"
              >
                Order More Cards &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
