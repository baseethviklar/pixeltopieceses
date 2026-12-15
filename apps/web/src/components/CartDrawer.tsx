import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  X, 
  Trash2, 
  Plus, 
  Minus, 
  ShoppingBag, 
  FileText, 
  ExternalLink, 
  ArrowRight, 
  ShieldCheck, 
  Sparkles, 
  Loader2,
  PenTool
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import type { CartItem } from '../context/CartContext';
import { loadDesignByFileId } from '../features/design-editor/designStorage';
import { getProductQuantityRule } from '../utils/quantityRules';

export default function CartDrawer() {
  const { 
    items, 
    subtotal, 
    isDrawerOpen, 
    closeDrawer, 
    updateQuantity, 
    removeItem, 
    actionLoading,
    error: cartError,
  } = useCart();
  
  const navigate = useNavigate();

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDrawerOpen) {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  // Prevent background scrolling when drawer is open
  useEffect(() => {
    if (isDrawerOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isDrawerOpen]);

  if (!isDrawerOpen) return null;

  const isImageArtwork = (fileId: string) => {
    const lower = fileId.toLowerCase();
    return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  };

  const handleBrowseCatalog = () => {
    closeDrawer();
    navigate('/visiting-cards');
  };

  const handleCheckoutNavigation = () => {
    closeDrawer();
    navigate('/checkout');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-labelledby="cart-drawer-title">
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-gray-900/60 backdrop-blur-xs transition-opacity duration-300 ease-in-out animate-in fade-in"
        onClick={closeDrawer}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col transform transition-transform duration-300 ease-in-out animate-in slide-in-from-right">
          
          {/* Header */}
          <div className="px-6 py-5 bg-gradient-to-r from-gray-900 to-[#173424] text-white flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/10 rounded-lg backdrop-blur-xs">
                <ShoppingBag className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h2 id="cart-drawer-title" className="text-base font-bold tracking-tight">
                  Production Cart
                </h2>
                <p className="text-xs text-emerald-200/80">
                  {items.length === 0 ? 'Empty queue' : `${items.length} print ${items.length === 1 ? 'batch' : 'batches'} ready`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeDrawer}
              className="text-gray-300 hover:text-white p-2 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Close cart drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {cartError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {cartError}
              </div>
            )}
            {items.length === 0 ? (
              /* Empty State */
              <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                <div className="w-20 h-20 bg-emerald-50 text-emerald-700 rounded-3xl flex items-center justify-center mb-5 border border-emerald-100 shadow-inner">
                  <ShoppingBag className="w-10 h-10 stroke-[1.5]" />
                </div>
                <h3 className="text-lg font-bold text-gray-900 mb-1">
                  Your cart is empty
                </h3>
                <p className="text-xs text-gray-500 max-w-xs mb-6 leading-relaxed">
                  You haven't queued any print runs yet. Configure your visiting cards with precision commercial specs.
                </p>
                <button
                  type="button"
                  onClick={handleBrowseCatalog}
                  className="bg-[#173424] hover:bg-[#122b1d] text-white text-xs font-bold py-3 px-6 rounded-xl transition-all shadow-md shadow-emerald-950/20 hover:-translate-y-0.5 flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>Browse Visiting Cards</span>
                </button>
              </div>
            ) : (
              /* Line Items */
              <div className="space-y-4">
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
                    <div 
                      key={item.id} 
                      className="bg-white border border-gray-200/90 rounded-2xl p-4.5 shadow-xs hover:border-emerald-300/80 transition-all"
                    >
                      {/* Top Row: Title & Remove */}
                      <div className="flex items-start justify-between gap-3 mb-2.5">
                        <div>
                          <h4 className="text-sm font-bold text-gray-900 leading-snug">
                            {item.productName}
                          </h4>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="inline-flex items-center text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                              Shape: {shapeOption}
                            </span>
                            <span className="text-[11px] text-gray-400 font-medium">
                              MOQ: {quantityRule.moqLabel}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          disabled={actionLoading}
                          className="text-gray-400 hover:text-rose-600 p-1 rounded-md hover:bg-rose-50 transition-colors disabled:opacity-50"
                          title="Remove item"
                          aria-label={`Remove ${item.productName} from cart`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Artwork Proof Badge / Thumbnail */}
                      <div className="bg-gray-50 border border-gray-100 rounded-xl p-2.5 mb-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isImageArtwork(item.artworkFileId) ? (
                            <img
                              src={`/api/v1/uploads/${item.artworkFileId}`}
                              alt="Artwork Proof Thumbnail"
                              className="w-8 h-8 rounded-lg object-cover border border-gray-200 bg-white shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                          )}
                          <div className="truncate">
                            <span className="text-[11px] font-bold text-gray-800 block truncate">
                              {backFileId ? 'Front & Back Artwork' : 'Print-Ready Artwork'}
                            </span>
                            <span className="text-[10px] text-emerald-700 flex items-center gap-1 font-medium">
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              MinIO Verified Proof
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          {canEditInStudio && (
                            <Link
                              to={editHref}
                              onClick={closeDrawer}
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
                            className="text-[10px] text-gray-500 hover:text-emerald-700 font-semibold inline-flex items-center gap-1"
                          >
                            {backFileId ? 'Front' : 'View'} <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                          {backFileId && (
                            <a
                              href={`/api/v1/uploads/${backFileId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-gray-500 hover:text-emerald-700 font-semibold inline-flex items-center gap-1"
                            >
                              Back <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Bottom Row: Stepper & Pricing */}
                      <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                        {/* Product-Specific Quantity Stepper */}
                        <div className="flex items-center gap-2">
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
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-xs"
                              title={`Decrease ${quantityRule.step.toLocaleString()} units`}
                              aria-label={`Decrease quantity by ${quantityRule.step.toLocaleString()}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-16 text-center text-xs font-bold text-gray-900 select-none">
                              {item.quantity.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void updateQuantity(item.id, item.quantity + quantityRule.step).catch(() => {})
                              }
                              disabled={actionLoading}
                              className="w-7 h-7 flex items-center justify-center text-gray-600 hover:bg-gray-100 disabled:opacity-30 transition-colors text-xs"
                              title={`Increase ${quantityRule.step.toLocaleString()} units`}
                              aria-label={`Increase quantity by ${quantityRule.step.toLocaleString()}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="text-[10px] text-gray-400 font-medium">
                            units
                          </span>
                        </div>

                        {/* Price & Unit Price */}
                        <div className="text-right">
                          <span className="text-sm font-extrabold text-gray-900 tracking-tight block">
                            &#8377;{item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                          <span className="text-[10px] text-gray-500 font-medium">
                            &#8377;{item.unitPrice.toFixed(2)}/{quantityRule.unitLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer (Only if items exist) */}
          {items.length > 0 && (
            <div className="border-t border-gray-200 bg-gray-50/80 p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500 font-medium uppercase tracking-wider">
                    Production Subtotal
                  </span>
                  <span className="text-xl font-extrabold text-gray-900 tracking-tight">
                    &#8377;{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 leading-tight">
                  Taxes (18% GST) &amp; Bangalore facility shipping calculated at checkout.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleCheckoutNavigation}
                  disabled={actionLoading}
                  className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-3.5 px-4 rounded-xl font-bold text-xs transition-all shadow-md shadow-emerald-950/20 flex items-center justify-center gap-2 hover:-translate-y-0.5 disabled:opacity-50"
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

                <Link
                  to="/cart"
                  onClick={closeDrawer}
                  className="w-full block text-center py-2 text-xs font-semibold text-gray-600 hover:text-[#173424] transition-colors"
                >
                  View Full Cart &amp; Breakdown &rarr;
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
