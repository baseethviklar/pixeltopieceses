import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { 
  Layers, 
  ArrowLeft, 
  UploadCloud, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  ShieldCheck, 
  Sparkles, 
  Loader2, 
  ShoppingCart, 
  Check,
  Mail,
  Printer,
  Eye,
  PenTool
} from 'lucide-react';
import { ProofingModal } from '../components/ProofingModal';
import {
  getProductQuantityRule,
  validateProductQuantity,
} from '../utils/quantityRules';
import { getProductDimensions } from '../features/design-editor/dimensions';
import {
  loadDesignByFileId,
  loadDesignDraft,
  saveDesignForFileId,
} from '../features/design-editor/designStorage';
import type {
  EditorDocument,
  EditorSavePayload,
  PreflightSummary,
} from '../features/design-editor/types';

const DesignEditorModal = lazy(
  () => import('../features/design-editor/DesignEditorModal'),
);

interface VariantOption {
  id: string;
  product_id: string;
  axis: string;
  value: string;
  price_delta: string;
}

interface QuantityTier {
  id: string;
  product_id: string;
  variant_option_id: string | null;
  min_quantity: number;
  unit_price: string;
}

interface ProductDetail {
  id: string;
  sku?: string | null;
  category: string;
  name: string;
  slug: string;
  base_price: string;
  trimWidthMm?: number | null;
  trimHeightMm?: number | null;
  bleedMm?: number | null;
  defaultDpi?: number | null;
  active: boolean;
  spec: {
    dpi?: number;
    bleed_mm?: string | number;
    trim_size_mm?: string;
    safety_margin_mm?: string | number;
    substrate?: string;
    finishes?: string[];
  };
  variants: VariantOption[];
  quantityTiers: QuantityTier[];
}

interface CalculationResult {
  unit_price: number;
  total: number;
  breakdown: Record<string, number>;
}

export default function ProductDetailPage() {
  const { slug: routeSlug } = useParams<{ slug: string }>();
  const location = useLocation();

  // Resolve slug dynamically across friendly routes (/stationery/letterheads, /marketing/flyers, /envelopes/dl)
  let slug = routeSlug;
  if (!slug) {
    if (location.pathname.includes('letterhead')) slug = 'letterheads-a4';
    else if (location.pathname.includes('flyer')) slug = 'flyers-a5';
    else if (location.pathname.includes('envelope')) slug = 'envelopes-dl';
    else slug = 'visiting-cards';
  }

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Configuration state
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState<number>(1000);
  const [calcResult, setCalcResult] = useState<CalculationResult | null>(null);
  const [calculating, setCalculating] = useState<boolean>(false);

  // File upload state
  const [uploadedFile, setUploadedFile] = useState<{ name: string; fileId: string; size: number } | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProofingOpen, setIsProofingOpen] = useState<boolean>(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [isProofApproved, setIsProofApproved] = useState<boolean>(false);

  // In-browser design editor state
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [editorDocument, setEditorDocument] = useState<EditorDocument | null>(null);
  const [fallbackArtwork, setFallbackArtwork] = useState<{
    frontFileId: string;
    backFileId?: string | null;
  } | null>(null);
  const [backArtwork, setBackArtwork] = useState<{ fileId: string; previewUrl: string } | null>(null);
  const [editorPreflight, setEditorPreflight] = useState<PreflightSummary | null>(null);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const { addToCart, actionLoading } = useCart();

  // 1. Fetch Product Metadata
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setLoadError(null);

    const fetchProduct = async () => {
      try {
        const res = await fetch(`/api/v1/products/${slug}`);
        if (!res.ok) {
          throw new Error('Failed to load product specifications');
        }
        const data: ProductDetail = await res.json();
        if (isMounted) {
          setProduct(data);

          // Initialize default options from variants
          const defaults: Record<string, string> = {};
          data.variants.forEach((v) => {
            if (!defaults[v.axis]) {
              defaults[v.axis] = v.value;
            }
          });
          setSelectedOptions(defaults);

          // Initialize quantity based on product base tiers
          const baseTiers = data.quantityTiers.filter((t) => t.variant_option_id === null);
          if (baseTiers.length > 0) {
            setQuantity(baseTiers[0].min_quantity);
          } else {
            setQuantity(data.sku === 'VISITING_CARD' ? 1000 : 500);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setLoadError(err.message || 'Product not found');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchProduct();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  // 1b. Hydrate saved studio design (?designId=...) or auto-open studio (?openEditor=1)
  useEffect(() => {
    if (!product) return;
    const params = new URLSearchParams(location.search);
    const designIdParam = params.get('designId');
    const backIdParam = params.get('backId');
    const openEditorParam = params.get('openEditor');

    if (designIdParam) {
      const savedRecord = loadDesignByFileId(designIdParam);
      if (savedRecord && savedRecord.document.productSlug === product.slug) {
        const resolvedBackId = savedRecord.backFileId || backIdParam || null;
        setEditorDocument(savedRecord.document);
        setFallbackArtwork(null);
        setUploadedFile({
          name: `${product.slug}-custom-design.png`,
          fileId: savedRecord.frontFileId,
          size: 0,
        });
        setLocalPreviewUrl(`/api/v1/uploads/${savedRecord.frontFileId}`);
        setBackArtwork(
          resolvedBackId
            ? {
                fileId: resolvedBackId,
                previewUrl: `/api/v1/uploads/${resolvedBackId}`,
              }
            : null,
        );
        setEditorPreflight(savedRecord.preflight || null);
        setIsProofApproved(true);
        setIsEditorOpen(true);
      } else {
        // Cross-device / cleared localStorage recovery using backend-persisted MinIO file IDs
        setEditorDocument(null);
        setFallbackArtwork({
          frontFileId: designIdParam,
          backFileId: backIdParam || null,
        });
        setUploadedFile({
          name: `${product.slug}-custom-design.png`,
          fileId: designIdParam,
          size: 0,
        });
        setLocalPreviewUrl(`/api/v1/uploads/${designIdParam}`);
        setBackArtwork(
          backIdParam
            ? {
                fileId: backIdParam,
                previewUrl: `/api/v1/uploads/${backIdParam}`,
              }
            : null,
        );
        setEditorPreflight(null);
        setIsProofApproved(true);
        setIsEditorOpen(true);
      }
      return;
    }

    if (openEditorParam === '1' || openEditorParam === 'true') {
      const draft = loadDesignDraft(product.slug);
      if (draft) {
        setEditorDocument(draft.document);
      }
      setIsEditorOpen(true);
    }
  }, [product, location.search]);

  // 2. Live Calculation Trigger
  useEffect(() => {
    if (!product || Object.keys(selectedOptions).length === 0) return;

    let isMounted = true;
    setCalculating(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/products/${product.slug}/calculate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quantity,
            options: selectedOptions,
          }),
        });

        if (res.ok) {
          const data: CalculationResult = await res.json();
          if (isMounted) {
            setCalcResult(data);
          }
        } else {
          const errData = await res.json();
          console.error('Calculation error from backend:', errData);
        }
      } catch (err) {
        console.error('Live calculation network error:', err);
      } finally {
        if (isMounted) {
          setCalculating(false);
        }
      }
    }, 150); // slight debounce for smooth responsive UX

    return () => {
      clearTimeout(timer);
      isMounted = false;
    };
  }, [product, quantity, selectedOptions]);

  // Handle file selection and upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);

    // Validate size (30MB)
    const MAX_SIZE = 30 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setUploadError('File exceeds the maximum limit of 30MB.');
      return;
    }

    // Validate extension
    const validExtensions = ['.pdf', '.png', '.jpg', '.jpeg', '.tif', '.tiff'];
    const fileName = file.name.toLowerCase();
    const hasValidExt = validExtensions.some((ext) => fileName.endsWith(ext));
    if (!hasValidExt) {
      setUploadError('Disallowed file type. Allowed: PDF, PNG, JPG, TIFF.');
      return;
    }

    setUploading(true);
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(previewUrl);
    setIsProofApproved(false);
    setEditorDocument(null);
    setFallbackArtwork(null);
    setBackArtwork(null);
    setEditorPreflight(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/v1/uploads', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (res.ok) {
        setUploadedFile({
          name: file.name,
          fileId: data.fileId,
          size: file.size,
        });
      } else {
        setUploadError(data.error || 'Failed to upload artwork file.');
      }
    } catch (err) {
      setUploadError('Network error uploading file.');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenEditor = () => {
    if (!product) return;
    if (!editorDocument) {
      const draft = loadDesignDraft(product.slug);
      if (draft) {
        setEditorDocument(draft.document);
      }
    }
    setUploadError(null);
    setIsEditorOpen(true);
  };

  const handleEditorSave = (payload: EditorSavePayload) => {
    if (!product) return;

    const saveResult = saveDesignForFileId(payload.frontFileId, {
      document: payload.document,
      frontFileId: payload.frontFileId,
      backFileId: payload.backFileId,
      preflight: payload.preflight,
    });

    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    setEditorDocument(payload.document);
    setFallbackArtwork(null);
    setUploadedFile({
      name: `${product.slug}-custom-design.png`,
      fileId: payload.frontFileId,
      size: payload.frontFileSize,
    });
    setLocalPreviewUrl(payload.frontPreviewUrl);
    setBackArtwork(
      payload.backFileId && payload.backPreviewUrl
        ? { fileId: payload.backFileId, previewUrl: payload.backPreviewUrl }
        : null,
    );
    setEditorPreflight(payload.preflight || null);
    setIsProofApproved(true);
    setIsEditorOpen(false);
    setToastMessage(
      saveResult.quotaExceeded
        ? `300 DPI design exported (${payload.exportDimensions.width}×${payload.exportDimensions.height} px) & attached, but browser storage quota prevented saving an offline editable draft.`
        : `300 DPI custom design exported (${payload.exportDimensions.width}×${payload.exportDimensions.height} px) & attached!`,
    );
    setTimeout(() => setToastMessage(null), saveResult.quotaExceeded ? 7000 : 4500);
  };

  const handleAddToCart = async () => {
    if (!uploadedFile) {
      setToastMessage('Please upload your print-ready artwork file before adding to cart.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    if (!product) return;

    const qtyValidation = validateProductQuantity(quantity, quantityRule);
    if (!qtyValidation.valid) {
      setToastMessage(qtyValidation.error);
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    try {
      await addToCart({
        productId: product.id,
        quantity,
        options: selectedOptions,
        artworkFileId: uploadedFile.fileId,
        backArtworkFileId: backArtwork?.fileId || null,
      });
      setToastMessage(`Added ${quantity.toLocaleString()} units to production cart!`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err: any) {
      setToastMessage(err.message || 'Failed to add item to cart');
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  // Group variants by axis
  const variantAxes = product
    ? Array.from(new Set(product.variants.map((v) => v.axis)))
    : [];

  // Available quantities from base tiers
  const availableQuantities = product
    ? Array.from(
        new Set(
          product.quantityTiers
            .filter((t) => t.variant_option_id === null)
            .map((t) => t.min_quantity)
        )
      ).sort((a, b) => a - b)
    : [1000, 2000];

  const quantityRule = getProductQuantityRule({
    sku: product?.sku,
    slug: product?.slug,
    category: product?.category,
    baseTierMinQuantities: availableQuantities,
  });
  const minMoq = quantityRule.minQuantity;
  const step = quantityRule.step;
  const unitLabel = quantityRule.unitLabel;

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto py-16 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 animate-pulse">
          <div className="lg:col-span-5 h-96 bg-gray-200 rounded-2xl"></div>
          <div className="lg:col-span-7 space-y-6">
            <div className="h-8 w-64 bg-gray-200 rounded"></div>
            <div className="h-24 bg-gray-200 rounded"></div>
            <div className="h-40 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !product) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <div className="bg-white p-8 rounded-2xl border border-gray-200 shadow-xs">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-gray-900 mb-2">Product Not Found</h1>
          <p className="text-xs text-gray-500 mb-6">
            The requested product configuration could not be loaded from our catalog.
          </p>
          <Link
            to="/visiting-cards"
            className="inline-flex items-center gap-2 text-xs font-bold bg-[#173424] text-white px-4 py-2.5 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Catalog</span>
          </Link>
        </div>
      </div>
    );
  }

  const isSquare = selectedOptions['shape'] === 'square';
  const isRounded = selectedOptions['shape'] === 'rounded';
  const isLetterhead = product.sku === 'LETTERHEAD_A4' || product.category === 'stationery_letterheads';
  const isFlyer = product.sku === 'FLYER_A5' || product.category === 'marketing_flyers';
  const isEnvelope = product.sku === 'ENVELOPE_DL' || product.category === 'envelopes';

  const trimText = product.trimWidthMm && product.trimHeightMm
    ? `${product.trimWidthMm} × ${product.trimHeightMm} mm`
    : product.spec?.trim_size_mm || '85 × 55 mm';

  return (
    <div className="py-10 bg-gray-50 min-h-full">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-8">
          <Link to="/" className="hover:text-gray-900 transition-colors">
            Home
          </Link>
          <span>/</span>
          <Link to={`/category/${product.category}`} className="hover:text-gray-900 transition-colors capitalize">
            {product.category.replace(/_/g, ' ')}
          </Link>
          <span>/</span>
          <span className="font-semibold text-gray-800">{product.name}</span>
        </div>

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 max-w-md bg-[#173424] text-white p-4 rounded-xl shadow-2xl border border-emerald-500/40 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-4">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs leading-relaxed font-medium">
              {toastMessage}
            </div>
            <button
              onClick={() => setToastMessage(null)}
              className="text-emerald-300 hover:text-white text-xs font-bold ml-2"
            >
              &times;
            </button>
          </div>
        )}

        {/* 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* ================= LEFT COLUMN: SPECS & VISUAL PREVIEW ================= */}
          <div className="lg:col-span-5 space-y-6">
            {/* Visual Die-Cut / Substrate Preview */}
            <div className="bg-white rounded-2xl border border-gray-200 p-8 shadow-xs overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Real-Time Dimension Geometry</span>
                </span>
                <span className="text-[11px] font-mono text-gray-400">
                  {trimText} (+3mm bleed)
                </span>
              </div>

              {/* Dynamic Interactive Card / Sheet Graphic */}
              <div className="bg-gradient-to-br from-gray-900 via-[#173424] to-[#0f2318] p-8 rounded-xl flex items-center justify-center min-h-[280px] relative">
                {isLetterhead ? (
                  // A4 Letterhead Aspect Ratio (Portrait 210x297mm)
                  <div className="w-48 h-64 bg-white/10 backdrop-blur-md border border-white/20 text-white p-5 rounded-sm flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center border-b border-white/20 pb-2">
                      <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">
                        ISO A4 &bull; 210×297 mm
                      </span>
                      <FileText className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="space-y-1.5 py-4 opacity-40">
                      <div className="h-1.5 w-3/4 bg-white rounded"></div>
                      <div className="h-1.5 w-full bg-white rounded"></div>
                      <div className="h-1.5 w-5/6 bg-white rounded"></div>
                    </div>
                    <div>
                      <p className="text-xs font-extrabold tracking-tight truncate">{product.name}</p>
                      <p className="text-[10px] text-emerald-100/70">
                        {selectedOptions['paper'] ? selectedOptions['paper'].toUpperCase() : '100 GSM'} &bull; Laser-Safe
                      </p>
                    </div>
                  </div>
                ) : isFlyer ? (
                  // A5 Flyer Aspect Ratio (Portrait 148x210mm)
                  <div className="w-44 h-60 bg-white/10 backdrop-blur-md border border-white/20 text-white p-5 rounded-sm flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center border-b border-white/20 pb-2">
                      <span className="text-[9px] font-mono tracking-widest text-amber-300 uppercase">
                        Half A4 &bull; 148×210 mm
                      </span>
                      <Printer className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="text-center py-6">
                      <span className="text-xs font-black tracking-wider text-amber-200 uppercase block">Full Bleed CMYK</span>
                      <span className="text-[9px] text-white/60">Offset Lithography</span>
                    </div>
                    <div>
                      <p className="text-xs font-extrabold tracking-tight truncate">{product.name}</p>
                      <p className="text-[10px] text-amber-100/70">
                        {selectedOptions['paper'] ? selectedOptions['paper'].toUpperCase() : '130 GSM'} Art Paper
                      </p>
                    </div>
                  </div>
                ) : isEnvelope ? (
                  // DL Envelope Aspect Ratio (Landscape 110x220mm)
                  <div className="w-72 h-36 bg-white/10 backdrop-blur-md border border-white/20 text-white p-4 rounded-sm flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">
                        DL Wallet &bull; 110×220 mm
                      </span>
                      <Mail className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="border border-dashed border-white/30 rounded p-2 text-right self-end w-28">
                      <span className="text-[8px] text-white/50 block">Peel &amp; Seal Flap</span>
                    </div>
                    <div>
                      <p className="text-xs font-extrabold tracking-tight truncate">{product.name}</p>
                      <p className="text-[10px] text-emerald-100/70">
                        100 GSM Maplitho &bull; {selectedOptions['shape'] === 'window' ? 'Window Envelope' : 'Standard'}
                      </p>
                    </div>
                  </div>
                ) : (
                  // Visiting Cards (85x55mm) with dynamic shape corners
                  <div
                    className={`bg-white/10 backdrop-blur-md border border-white/20 text-white p-5 flex flex-col justify-between shadow-2xl transition-all duration-300 ${
                      isSquare
                        ? 'w-48 h-48 rounded-lg'
                        : isRounded
                        ? 'w-64 h-36 rounded-2xl'
                        : 'w-64 h-36 rounded-sm'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-mono tracking-widest text-emerald-300 uppercase">
                        {isRounded ? '6mm Radius' : isSquare ? '1:1 Square' : 'Guillotine Cut'}
                      </span>
                      <Layers className="w-4 h-4 text-emerald-400" />
                    </div>

                    <div>
                      <p className="text-sm font-extrabold tracking-tight truncate">{product.name}</p>
                      <p className="text-[10px] text-emerald-100/70">
                        {selectedOptions['shape'] ? selectedOptions['shape'].toUpperCase() : 'STANDARD'} &bull; 350 GSM Artboard
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Industrial Press Bleed & Safety Specifications Card */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs">
              <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Commercial Press Guidelines</span>
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs mb-4">
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <span className="text-gray-400 block text-[10px] uppercase font-bold">Trim Size</span>
                  <span className="font-bold text-gray-800">{trimText}</span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <span className="text-gray-400 block text-[10px] uppercase font-bold">Bleed Margin</span>
                  <span className="font-bold text-gray-800">{product.bleedMm || product.spec?.bleed_mm || 3} mm per edge</span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <span className="text-gray-400 block text-[10px] uppercase font-bold">Safety Margin</span>
                  <span className="font-bold text-gray-800">{product.spec?.safety_margin_mm || 3} mm inward</span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <span className="text-gray-400 block text-[10px] uppercase font-bold">Color / Resolution</span>
                  <span className="font-bold text-gray-800">CMYK &bull; {product.defaultDpi || product.spec?.dpi || 300} DPI</span>
                </div>
              </div>

              {product.spec?.substrate && (
                <div className="mb-3 text-[11px] text-gray-600 bg-gray-50 p-3 rounded-lg border border-gray-100">
                  <strong className="text-gray-800 block mb-0.5">Substrate Stock:</strong>
                  {product.spec.substrate}
                </div>
              )}

              <div className="text-[11px] text-gray-500 bg-emerald-50/60 border border-emerald-100 p-3 rounded-lg">
                <strong>Pre-flight Note:</strong> Please ensure critical text and logos remain within the safety zone to avoid trimming displacement during hydraulic die-cutting.
              </div>
            </div>
          </div>

          {/* ================= RIGHT COLUMN: CONFIGURATOR & CALCULATION ================= */}
          <div className="lg:col-span-7 space-y-6">
            {/* Header & Base Price Badge */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md">
                  Wholesale Tier Matrix
                </span>
                <span className="text-xs font-semibold text-gray-400">
                  SKU: {product.sku || product.slug}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight mb-2">
                {product.name}
              </h1>
              <p className="text-xs sm:text-sm text-gray-500 leading-relaxed">
                Configure your commercial production specifications below. Prices are calculated dynamically against our press volume tiers.
              </p>
            </div>

            {/* Dynamic Variant Selectors */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-xs space-y-6">
              {variantAxes.map((axis) => {
                const optionsForAxis = product.variants.filter((v) => v.axis === axis);
                const currentSelected = selectedOptions[axis];

                return (
                  <div key={axis} className="border-b border-gray-100 pb-6 last:border-0 last:pb-0">
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                      Select {axis}
                    </label>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {optionsForAxis.map((opt) => {
                        const isSelected = currentSelected === opt.value;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [axis]: opt.value,
                              }))
                            }
                            className={`p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between ${
                              isSelected
                                ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                : 'bg-white border-gray-200 hover:border-gray-300 hover:bg-gray-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-gray-900 capitalize">
                                {opt.value.replace(/_/g, ' ')}
                              </span>
                              {isSelected && (
                                <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </div>
                              )}
                            </div>
                            <span className="text-[10px] text-gray-500">
                              {Number(opt.price_delta) > 0 ? `+₹${opt.price_delta}/unit` : 'Included in base'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Quantity Selector: Adapts to Product MOQ & Multiples */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-700" htmlFor="quantity-select">
                    Quantity (Min. {minMoq.toLocaleString()} &bull; Multiples of {step.toLocaleString()})
                  </label>
                  <span className="text-[11px] text-emerald-700 font-semibold">
                    Higher volume = lower unit cost
                  </span>
                </div>

                {/* Quick select pills */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                  {availableQuantities.map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setQuantity(qty)}
                      className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                        quantity === qty
                          ? 'bg-[#173424] text-white border-[#173424] shadow-xs'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      {qty.toLocaleString()} units
                    </button>
                  ))}
                </div>

                {/* Stepper with strict increment rules */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden bg-white">
                    <button
                      type="button"
                      disabled={quantity <= minMoq}
                      onClick={() => setQuantity((q) => Math.max(minMoq, q - step))}
                      className="px-3.5 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                      aria-label={`Decrease quantity by ${step}`}
                    >
                      -
                    </button>
                    <span className="px-4 py-2 font-mono text-xs font-bold text-gray-900 select-none">
                      {quantity.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => q + step)}
                      className="px-3.5 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors"
                      aria-label={`Increase quantity by ${step}`}
                    >
                      +
                    </button>
                  </div>
                  <span className="text-[11px] text-gray-400">
                    Step: &plusmn;{step.toLocaleString()} units
                  </span>
                </div>
              </div>
            </div>

            {/* Print-Ready Artwork Upload OR In-Browser Design Editor */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                  Design Online or Upload Print-Ready Artwork
                </h3>
                <button
                  type="button"
                  onClick={handleOpenEditor}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#173424] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#122b1d] cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{editorDocument ? 'Edit in Design Studio' : 'Design Online'}</span>
                </button>
              </div>
              <p className="text-xs text-gray-500 mb-4">
                Create your custom front &amp; back layout in our 300 DPI studio or attach a print-ready file (PDF, PNG, JPG, TIFF up to 30MB).
              </p>

              {uploadError && (
                <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadedFile ? (
                <div className="space-y-3">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {localPreviewUrl && (uploadedFile.name.endsWith('.png') || uploadedFile.name.endsWith('.jpg') || uploadedFile.name.endsWith('.jpeg')) ? (
                        <img
                          src={localPreviewUrl}
                          alt="Front Artwork Preview"
                          className="w-14 h-10 rounded-lg object-cover border border-emerald-300 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5" />
                        </div>
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-bold text-gray-900 truncate max-w-[180px] sm:max-w-xs">
                            {uploadedFile.name}
                          </p>
                          {isProofApproved && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <Check className="w-3 h-3 text-emerald-600" />
                              Proof Approved
                            </span>
                          )}
                          {editorPreflight && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-emerald-800 border border-emerald-300">
                              {editorPreflight.dpi} DPI &bull; {editorPreflight.bleedCompliant ? 'Bleed OK' : 'Check Bleed'}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-emerald-700">
                          {uploadedFile.size > 0
                            ? `${(uploadedFile.size / (1024 * 1024)).toFixed(2)} MB • `
                            : ''}
                          Uploaded &amp; Verified
                          {backArtwork ? ' • Front & Back Ready' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {editorDocument && (
                        <button
                          type="button"
                          onClick={handleOpenEditor}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#173424] hover:bg-[#122b1d] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                        >
                          <PenTool className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Edit Design</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsProofingOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                        title="Inspect trim, bleed, and safe margins on canvas"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Visual Proof</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedFile(null);
                          if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
                            URL.revokeObjectURL(localPreviewUrl);
                          }
                          setLocalPreviewUrl(null);
                          setIsProofApproved(false);
                          setEditorDocument(null);
                          setFallbackArtwork(null);
                          setBackArtwork(null);
                          setEditorPreflight(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="text-xs text-gray-400 hover:text-rose-600 font-semibold px-2 py-1 cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  </div>

                  {backArtwork && (
                    <div className="px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl flex items-center justify-between text-xs">
                      <div className="flex items-center gap-3">
                        <img
                          src={backArtwork.previewUrl}
                          alt="Back Artwork Preview"
                          className="w-12 h-8 rounded object-cover border border-gray-300 bg-white"
                        />
                        <span className="font-semibold text-gray-700">
                          Back Side Design Attached (300 DPI PNG)
                        </span>
                      </div>
                      <a
                        href={`/api/v1/uploads/${backArtwork.fileId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-700 hover:underline font-semibold"
                      >
                        View Back
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    id="file-upload"
                    accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <label
                    htmlFor="file-upload"
                    className={`border-2 border-dashed rounded-xl p-6 text-center flex flex-col items-center justify-center cursor-pointer transition-colors ${
                      uploading
                        ? 'bg-gray-50 border-gray-300 pointer-events-none'
                        : 'border-gray-300 hover:border-emerald-600 hover:bg-emerald-50/30'
                    }`}
                  >
                    {uploading ? (
                      <div className="flex flex-col items-center">
                        <Loader2 className="w-6 h-6 text-emerald-700 animate-spin mb-2" />
                        <span className="text-xs font-semibold text-gray-700">Uploading artwork to MinIO...</span>
                      </div>
                    ) : (
                      <>
                        <UploadCloud className="w-8 h-8 text-gray-400 mb-2" />
                        <span className="text-xs font-bold text-gray-800">
                          Click to select or drag and drop artwork
                        </span>
                        <span className="text-[11px] text-gray-400 mt-1">
                          PDF, PNG, JPG, TIFF &bull; Up to 30MB
                        </span>
                      </>
                    )}
                  </label>
                </div>
              )}
            </div>

            {/* Live Pricing Summary & Action Card */}
            <div className="bg-white rounded-2xl border border-emerald-900/20 p-6 sm:p-8 shadow-md relative overflow-hidden bg-gradient-to-b from-white to-emerald-50/20">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-4">
                <div>
                  <span className="text-[10px] uppercase font-bold text-gray-400 block tracking-wider">
                    Calculated Batch Total
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-extrabold text-gray-900 tracking-tight">
                      {calculating ? (
                        <span className="text-gray-400 text-xl font-normal flex items-center gap-2">
                          <Loader2 className="w-4 h-4 animate-spin" /> Updating...
                        </span>
                      ) : calcResult ? (
                        <>&#8377;{calcResult.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</>
                      ) : (
                        <>&#8377;{(Number(product.base_price) * quantity).toFixed(2)}</>
                      )}
                    </span>
                    <span className="text-xs font-semibold text-emerald-700">
                      {calcResult && (
                        <>(₹{calcResult.unit_price.toFixed(2)} / {unitLabel})</>
                      )}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-gray-400 block">
                    Quantity
                  </span>
                  <span className="text-sm font-bold text-gray-800">
                    {quantity.toLocaleString()} units
                  </span>
                </div>
              </div>

              {/* Price Breakdown */}
              {calcResult && calcResult.breakdown && (
                <div className="space-y-1 text-xs text-gray-500 mb-6 bg-white p-3 rounded-xl border border-gray-100">
                  <div className="flex justify-between">
                    <span>Base Tier ({quantity.toLocaleString()} units):</span>
                    <span className="font-mono font-medium text-gray-800">
                      ₹{calcResult.breakdown.base_tier?.toFixed(2)}/{unitLabel}
                    </span>
                  </div>
                  {Object.entries(calcResult.breakdown)
                    .filter(([k]) => k !== 'base_tier')
                    .map(([k, v]) => (
                      <div key={k} className="flex justify-between text-gray-500">
                        <span className="capitalize">{k.replace(/_/g, ' ')}:</span>
                        <span className="font-mono text-gray-700">
                          {v > 0 ? `+₹${v.toFixed(2)}/${unitLabel}` : '₹0.00'}
                        </span>
                      </div>
                    ))}
                </div>
              )}

              {/* Add to Cart Button */}
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={calculating || actionLoading}
                className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-4 px-6 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-950/20 hover:-translate-y-0.5 disabled:opacity-50"
              >
                <ShoppingCart className="w-4 h-4 text-emerald-400" />
                <span>Add to Production Cart &bull; &#8377;{calcResult ? calcResult.total.toLocaleString(undefined, { minimumFractionDigits: 2 }) : (Number(product.base_price) * quantity).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      {/* Visual Proofing Canvas Modal */}
      {product && (
        <ProofingModal
          isOpen={isProofingOpen}
          onClose={() => setIsProofingOpen(false)}
          artworkUrl={localPreviewUrl || (uploadedFile ? `/api/v1/uploads/${uploadedFile.fileId}` : null)}
          productName={product.name}
          sku={product.sku}
          trimWidthMm={getProductDimensions(product, selectedOptions).trimWidthMm}
          trimHeightMm={getProductDimensions(product, selectedOptions).trimHeightMm}
          bleedMm={getProductDimensions(product, selectedOptions).bleedMm}
          onApproved={() => {
            setIsProofApproved(true);
            setToastMessage('Visual proof verified & approved for prepress!');
            setTimeout(() => setToastMessage(null), 3500);
          }}
        />
      )}

      {/* In-Browser Design Editor Modal */}
      {product && isEditorOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 text-white">
              <div className="flex items-center gap-3 rounded-xl bg-[#0f2318] px-5 py-3 text-sm font-semibold shadow-xl">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                <span>Loading Design Studio...</span>
              </div>
            </div>
          }
        >
          <DesignEditorModal
            productId={product.id}
            productSlug={product.slug}
            productSku={product.sku}
            productName={product.name}
            dimensions={getProductDimensions(product, selectedOptions)}
            initialDocument={editorDocument}
            fallbackArtwork={fallbackArtwork}
            onClose={() => setIsEditorOpen(false)}
            onSave={handleEditorSave}
          />
        </Suspense>
      )}
    </div>
  );
}
