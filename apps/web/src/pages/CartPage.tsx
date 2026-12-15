import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  ShoppingBag, 
  Trash2, 
  Plus, 
  Minus, 
  FileText, 
  ExternalLink, 
  ShieldCheck, 
  ArrowRight, 
  ArrowLeft,
  Sparkles,
  Loader2,
  Printer,
  Info,
  PenTool
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import type { CartItem } from '../context/CartContext';
import { loadDesignByFileId } from '../features/design-editor/designStorage';
import { getProductQuantityRule } from '../utils/quantityRules';

export default function CartPage() {
  const { 
    items, 
    subtotal, 
    loading, 
    actionLoading, 
    updateQuantity, 
    removeItem, 
    clearCart,
    error: cartError,
  } = useCart();
  
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Production Cart | PixelToPieces Commercial Press';
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        'Review your commercial offset print queue, manage batch quantities, and proceed to checkout.'
      );
    }
  }, []);

  const isImageArtwork = (fileId: string) => {
    const lower = fileId.toLowerCase();
    return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  };

  // GST Calculation (18% for commercial print services in India)
  const estimatedGst = Math.round(subtotal * 0.18 * 100) / 100;
  const estimatedGrandTotal = Math.round((subtotal + estimatedGst) * 100) / 100;

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto py-20 px-4 sm:px-6 lg:px-8 text-center">
        <div className="inline-flex items-center gap-3 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs">
          <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
          <span className="text-sm font-semibold text-gray-700">Loading your production cart...</span>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-4xl mx-auto py-20 px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-3xl border border-gray-200/80 p-10 sm:p-16 text-center shadow-xs">
          <div className="w-24 h-24 bg-emerald-50 text-emerald-700 rounded-3xl flex items-center justify-center mx-auto mb-6 border border-emerald-100 shadow-inner">
            <ShoppingBag className="w-12 h-12 stroke-[1.5]" />
          </div>
          <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight mb-2">
            Your Production Cart is Empty
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 max-w-md mx-auto mb-8 leading-relaxed">
            You haven't configured any print batches yet. Select a product from our catalog to setup quantities, shapes, and upload your CMYK artwork.
          </p>
          <Link
            to="/visiting-cards"
            className="inline-flex items-center gap-2 bg-[#173424] hover:bg-[#122b1d] text-white text-xs sm:text-sm font-bold py-3.5 px-8 rounded-xl transition-all shadow-md shadow-emerald-950/20 hover:-translate-y-0.5"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span>Configure Visiting Cards</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      {/* Breadcrumb & Heading */}
      <div className="mb-8">
        <Link
          to="/visiting-cards"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-emerald-700 transition-colors mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Catalog</span>
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
            Production Cart &amp; Batch Review
          </h1>
          <span className="text-xs text-gray-500 font-medium">
            {items.length} print {items.length === 1 ? 'batch' : 'batches'} &bull; {items.reduce((acc, it) => acc + it.quantity, 0).toLocaleString()} total cards
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Cart Items Table */}
        <div className="lg:col-span-8 space-y-4">
          {cartError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {cartError}
            </div>
          )}
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
            {/* Desktop Table Header */}
            <div className="hidden md:grid grid-cols-12 gap-4 px-6 py-4 bg-gray-50 border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-500">
              <div className="col-span-5">Product &amp; Proof Specs</div>
              <div className="col-span-3 text-center">Batch Quantity</div>
              <div className="col-span-2 text-right">Unit Price</div>
              <div className="col-span-2 text-right">Total</div>
            </div>

            {/* Line Items List */}
            <div className="divide-y divide-gray-100">
              {items.map((item: CartItem) => {
                const shapeOption = item.options.shape 
                  ? item.options.shape.charAt(0).toUpperCase() + item.options.shape.slice(1)
                  : 'Standard';
                const savedDesign = loadDesignByFileId(item.artworkFileId);
                const backFileId = item.backArtworkFileId || savedDesign?.backFileId || null;
                const canEditInStudio = Boolean(savedDesign || isImageArtwork(item.artworkFileId));
                const editHref = `/category/${item.category}/${item.productSlug}?designId=${encodeURIComponent(item.artworkFileId)}${backFileId ? `&backId=${encodeURIComponent(backFileId)}` : ''}`;
                const quantityRule = getProductQuantityRule(item);

                return (
                  <div key={item.id} className="p-5 sm:p-6 hover:bg-gray-50/50 transition-colors">
                    <div className="md:grid md:grid-cols-12 md:gap-4 md:items-center">
                      
                      {/* Product & Proof Specs */}
                      <div className="col-span-5 space-y-2 mb-4 md:mb-0">
                        <div className="flex items-start justify-between md:justify-start gap-2">
                          <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-snug">
                            {item.productName}
                          </h2>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            disabled={actionLoading}
                            className="md:hidden text-gray-400 hover:text-rose-600 p-1"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                            Shape: {shapeOption}
                          </span>
                          <span className="text-[11px] text-gray-400">
                            Offset Lithography &bull; 350 GSM
                          </span>
                        </div>

                        {/* Artwork Proof Badge */}
                        <div className="bg-gray-50 border border-gray-200/80 rounded-xl p-2.5 flex items-center justify-between gap-3 max-w-sm">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isImageArtwork(item.artworkFileId) ? (
                              <img
                                src={`/api/v1/uploads/${item.artworkFileId}`}
                                alt="Artwork Proof"
                                className="w-9 h-9 rounded-lg object-cover border border-gray-200 bg-white shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                                <FileText className="w-4 h-4" />
                              </div>
                            )}
                            <div className="truncate">
                              <span className="text-[11px] font-bold text-gray-800 block truncate">
                                {backFileId ? 'Front + Back Proof' : `Artwork: ${item.artworkFileId.substring(0, 14)}...`}
                              </span>
                              <span className="text-[10px] text-emerald-700 flex items-center gap-1 font-medium">
                                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                MinIO Verified Proof
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {canEditInStudio && (
                              <Link
                                to={editHref}
                                className="text-[10px] text-emerald-700 hover:text-emerald-900 font-bold inline-flex items-center gap-1"
                              >
                                <PenTool className="w-2.5 h-2.5" />
                                Edit
                              </Link>
                            )}
                            <a
                              href={`/api/v1/uploads/${item.artworkFileId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-emerald-700 hover:text-emerald-800 font-bold inline-flex items-center gap-1"
                            >
                              {backFileId ? 'Front' : 'Inspect'} <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            {backFileId && (
                              <a
                                href={`/api/v1/uploads/${backFileId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] text-emerald-700 hover:text-emerald-800 font-bold inline-flex items-center gap-1"
                              >
                                Back <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quantity Stepper */}
                      <div className="col-span-3 flex flex-col items-start md:items-center justify-center mb-4 md:mb-0">
                        <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden bg-white shadow-2xs">
                          <button
                            type="button"
                            onClick={() =>
                              void updateQuantity(
                                item.id,
                                Math.max(quantityRule.minQuantity, item.quantity - quantityRule.step),
                              ).catch(() => {})
                            }
                            disabled={actionLoading || item.quantity <= quantityRule.minQuantity}
                            className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                            title={`Decrease ${quantityRule.step.toLocaleString()} units`}
                            aria-label={`Decrease quantity by ${quantityRule.step.toLocaleString()}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-20 text-center text-xs font-bold text-gray-900 select-none">
                            {item.quantity.toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void updateQuantity(item.id, item.quantity + quantityRule.step).catch(() => {})
                            }
                            disabled={actionLoading}
                            className="w-8 h-8 flex items-center justify-center text-gray-600 hover:bg-gray-100 disabled:opacity-30 transition-colors"
                            title={`Increase ${quantityRule.step.toLocaleString()} units`}
                            aria-label={`Increase quantity by ${quantityRule.step.toLocaleString()}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-[10px] text-gray-400 mt-1">
                          MOQ: {quantityRule.moqLabel} &bull; Step: &plusmn;{quantityRule.step.toLocaleString()} units
                        </span>
                      </div>

                      {/* Unit Price */}
                      <div className="col-span-2 text-left md:text-right mb-2 md:mb-0">
                        <span className="md:hidden text-[10px] uppercase font-bold text-gray-400 block">Unit Price:</span>
                        <span className="text-xs font-semibold text-gray-700">
                          &#8377;{item.unitPrice.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-gray-400 block">/{quantityRule.unitLabel}</span>
                      </div>

                      {/* Total & Desktop Remove */}
                      <div className="col-span-2 text-left md:text-right flex md:flex-col items-center md:items-end justify-between">
                        <div>
                          <span className="md:hidden text-[10px] uppercase font-bold text-gray-400 block">Subtotal:</span>
                          <span className="text-sm sm:text-base font-extrabold text-gray-900 tracking-tight">
                            &#8377;{item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          disabled={actionLoading}
                          className="hidden md:inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-rose-600 mt-2 transition-colors disabled:opacity-50"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>

                    </div>
                  </div>
                );
              })}
            </div>

            {/* Cart Table Bottom Actions */}
            <div className="p-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
              <button
                type="button"
                onClick={clearCart}
                disabled={actionLoading}
                className="text-xs font-semibold text-gray-500 hover:text-rose-600 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear entire cart</span>
              </button>

              <Link
                to="/visiting-cards"
                className="text-xs font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
              >
                <span>+ Add another print item</span>
              </Link>
            </div>
          </div>

          {/* Facility Print Specs Notice */}
          <div className="p-4 bg-emerald-50/70 border border-emerald-200/70 rounded-xl flex items-start gap-3 text-xs text-emerald-900">
            <Printer className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Commercial Offset Production Notice:</span> All runs are bundled on precision Heidelberg Speedmaster presses. Artwork proofs are validated against 3mm bleed and 300 DPI trim standards before plate generation.
            </div>
          </div>
        </div>

        {/* Right Column: Order Summary Card */}
        <div className="lg:col-span-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs sticky top-24 space-y-6">
            <h2 className="text-base font-bold text-gray-900 tracking-tight border-b border-gray-100 pb-3">
              Order Summary
            </h2>

            <div className="space-y-3 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Production Subtotal:</span>
                <span className="font-bold text-gray-900 font-mono">
                  &#8377;{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-1">
                  <span>Estimated GST (18%):</span>
                  <Info className="w-3 h-3 text-gray-400" />
                </span>
                <span className="font-medium text-gray-800 font-mono">
                  &#8377;{estimatedGst.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Bangalore Facility Courier:</span>
                <span className="font-semibold text-emerald-700">Calculated at Checkout</span>
              </div>

              <div className="border-t border-gray-200 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-bold text-gray-900">Estimated Total:</span>
                <div className="text-right">
                  <span className="text-xl font-extrabold text-gray-900 tracking-tight font-mono">
                    &#8377;{estimatedGrandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-gray-400 block">Includes 18% GST</span>
                </div>
              </div>
            </div>

            {/* Checkout Button */}
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              disabled={actionLoading || items.length === 0}
              className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-4 px-6 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-md shadow-emerald-950/20 hover:-translate-y-0.5 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {actionLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
              ) : (
                <>
                  <span>Proceed to Checkout</span>
                  <ArrowRight className="w-4 h-4 text-emerald-400" />
                </>
              )}
            </button>

            <div className="text-center">
              <Link
                to="/visiting-cards"
                className="text-xs text-gray-500 hover:text-gray-800 transition-colors font-medium"
              >
                &larr; Continue browsing catalog
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
