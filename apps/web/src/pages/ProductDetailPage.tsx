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
  PenTool,
  BookOpen,
  Tag,
  HeartHandshake,
  PackageCheck,
  ReceiptText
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
  ProductDimensions,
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
    requiresArtwork?: boolean;
    fixedQuantity?: number;
    unit_weight_g?: number;
    binding_margin_mm?: string | number;
    defaultOptions?: Record<string, string>;
  };
  variants: VariantOption[];
  quantityTiers: QuantityTier[];
}

interface CalculationResult {
  unit_price: number;
  total: number;
  breakdown: Record<string, number>;
  unit_weight_g?: number;
  total_weight_g?: number;
  setsPerBook?: number;
  copyMultiplier?: number;
  totalSheets?: number;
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

          // Initialize default options from variants or spec.defaultOptions (e.g. BILL_BOOK)
          const defaults: Record<string, string> = {
            ...(data.spec?.defaultOptions || {}),
          };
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
        if (product.sku === 'BILL_BOOK' && savedRecord.document.dimensions) {
          const docSize = savedRecord.document.dimensions.trimWidthMm >= 200 ? 'a4' : 'a5';
          setSelectedOptions((prev) => ({ ...prev, size: docSize }));
        }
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
      if (draft && doesDocumentMatchDimensions(draft.document, activeDimensions)) {
        setEditorDocument(draft.document);
      }
      setIsEditorOpen(true);
    }
  }, [product, location.search]);

  // 2. Live Calculation Trigger
  useEffect(() => {
    if (
      !product ||
      ((product.variants.length > 0 || product.sku === 'BILL_BOOK') &&
        Object.keys(selectedOptions).length === 0)
    ) {
      return;
    }
    if (
      product.sku === 'BILL_BOOK' &&
      selectedOptions.startingSerialNumber !== undefined &&
      !/^\d{1,8}$/.test(selectedOptions.startingSerialNumber)
    ) {
      return;
    }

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

  const doesDocumentMatchDimensions = (
    doc: EditorDocument | null | undefined,
    dims: ProductDimensions,
  ): boolean => {
    if (!doc?.dimensions) return true;
    return (
      Math.abs(doc.dimensions.trimWidthMm - dims.trimWidthMm) < 0.5 &&
      Math.abs(doc.dimensions.trimHeightMm - dims.trimHeightMm) < 0.5
    );
  };

  const clearArtworkAttachment = (reasonMessage?: string) => {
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
    if (reasonMessage) {
      setToastMessage(reasonMessage);
      setTimeout(() => setToastMessage(null), 5000);
    }
  };

  const handleOpenEditor = () => {
    if (!product) return;
    if (!editorDocument) {
      const draft = loadDesignDraft(product.slug);
      if (draft && doesDocumentMatchDimensions(draft.document, activeDimensions)) {
        setEditorDocument(draft.document);
      } else if (draft) {
        setToastMessage(
          `Saved draft dimensions (${draft.document.dimensions.trimWidthMm}×${draft.document.dimensions.trimHeightMm} mm) do not match selected size. Starting a fresh canvas.`,
        );
        setTimeout(() => setToastMessage(null), 5000);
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
    if (!product) return;

    const requiresArtwork = product.spec?.requiresArtwork !== false;
    if (requiresArtwork && !uploadedFile) {
      setToastMessage('Please upload your print-ready artwork file before adding to cart.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    const qtyValidation = validateProductQuantity(quantity, quantityRule);
    if (!qtyValidation.valid) {
      setToastMessage(qtyValidation.error);
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    if (
      product.sku === 'BILL_BOOK' &&
      !/^\d{1,8}$/.test(selectedOptions.startingSerialNumber || '001')
    ) {
      setToastMessage('Starting serial number must be 1 to 8 digits (e.g. 001).');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    try {
      await addToCart({
        productId: product.id,
        quantity,
        options: selectedOptions,
        artworkFileId: uploadedFile?.fileId || 'NO_ARTWORK_REQUIRED',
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
  const isBrochure = product.sku === 'BROCHURE_A4_TRIFOLD';
  const isSticker = product.sku === 'STICKER_LABEL';
  const isThankYouCard = product.sku === 'THANK_YOU_CARD_A6';
  const isWeddingInvite = product.sku === 'WEDDING_INVITE_5X7';
  const isSampleKit = product.sku === 'SAMPLE_KIT' || product.spec?.requiresArtwork === false;
  const isBillBook = product.sku === 'BILL_BOOK';
  const requiresArtwork = product.spec?.requiresArtwork !== false;
  const fixedQuantity = product.spec?.fixedQuantity;

  const activeDimensions = isBillBook
    ? {
        ...getProductDimensions(product, selectedOptions),
        trimWidthMm: selectedOptions['size'] === 'a4' ? 210 : 148,
        trimHeightMm: selectedOptions['size'] === 'a4' ? 297 : 210,
      }
    : getProductDimensions(product, selectedOptions);

  const trimText = isBillBook
    ? `${activeDimensions.trimWidthMm} × ${activeDimensions.trimHeightMm} mm`
    : product.trimWidthMm && product.trimHeightMm
    ? `${product.trimWidthMm} × ${product.trimHeightMm} mm`
    : product.spec?.trim_size_mm || '85 × 55 mm';

  // Bill Book derived helpers
  const billBookSize = selectedOptions['size'] === 'a4' ? 'a4' : 'a5';
  const billBookCopyType =
    selectedOptions['copyType'] === 'single' ||
    selectedOptions['copyType'] === 'triplicate'
      ? selectedOptions['copyType']
      : 'duplicate';
  const billBookSets = selectedOptions['setsPerBook'] === '50' ? 50 : 100;
  const billBookMultiplier = billBookCopyType === 'single' ? 1 : billBookCopyType === 'triplicate' ? 3 : 2;
  const billBookTotalSheets = billBookSets * billBookMultiplier;
  const billBookBindingEdge = selectedOptions['bindingEdge'] === 'top' ? 'top' : 'left';
  const rawSerial = (selectedOptions['startingSerialNumber'] || '001').trim();
  const isSerialValid = /^\d{1,8}$/.test(rawSerial);
  const serialStartNum = isSerialValid ? parseInt(rawSerial, 10) : 1;
  const serialEndNum = serialStartNum + quantity * billBookSets - 1;
  const serialPadWidth = rawSerial.length || 3;
  const serialRangeStart = String(serialStartNum).padStart(serialPadWidth, '0');
  const serialRangeEnd = String(serialEndNum).padStart(serialPadWidth, '0');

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
                ) : isBrochure ? (
                  // Tri-Fold Brochure A4 (Landscape 297x210mm folded to DL)
                  <div className="w-72 h-48 bg-white/10 backdrop-blur-md border border-white/20 text-white p-4 rounded-sm grid grid-cols-3 gap-2 shadow-2xl transition-all duration-300">
                    {[1, 2, 3].map((panel) => (
                      <div key={panel} className="border border-dashed border-white/25 rounded-xs p-2 flex flex-col justify-between">
                        <span className="text-[8px] font-mono text-emerald-300 uppercase">Panel {panel}</span>
                        {panel === 3 && <BookOpen className="w-3.5 h-3.5 text-emerald-400 self-end" />}
                      </div>
                    ))}
                    <div className="col-span-3 pt-1 flex items-center justify-between text-[10px] text-emerald-100/80">
                      <span className="font-bold truncate">{product.name}</span>
                      <span>{selectedOptions['paper'] ? selectedOptions['paper'].toUpperCase() : '170 GSM'}</span>
                    </div>
                  </div>
                ) : isSticker ? (
                  // Custom Sticker / Label (Square 50x50 / 75x75 mm)
                  <div className="w-48 h-48 bg-white/10 backdrop-blur-md border-2 border-dashed border-emerald-300/60 text-white p-5 rounded-2xl flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">
                        Die-Cut &bull; {selectedOptions['shape'] || '50x50mm'}
                      </span>
                      <Tag className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="text-center">
                      <span className="text-xs font-black tracking-wider text-white uppercase block">High-Adhesion</span>
                      <span className="text-[10px] text-emerald-200/80">
                        {selectedOptions['paper'] === 'waterproof_pvc_vinyl' ? 'Waterproof PVC Vinyl' : 'Chromo Label'}
                      </span>
                    </div>
                    <p className="text-[10px] font-bold text-center text-emerald-100/80 truncate">{product.name}</p>
                  </div>
                ) : isThankYouCard ? (
                  // Thank You / Insert Card (A6 105x148mm)
                  <div className="w-44 h-60 bg-white/10 backdrop-blur-md border border-white/20 text-white p-5 rounded-md flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center border-b border-white/20 pb-2">
                      <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">A6 &bull; 105×148 mm</span>
                      <HeartHandshake className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="text-center py-4">
                      <span className="text-sm font-extrabold text-white block">Thank You!</span>
                      <span className="text-[10px] text-emerald-100/75">D2C Unboxing Insert</span>
                    </div>
                    <p className="text-[10px] text-emerald-100/80">
                      350 GSM &bull; {selectedOptions['finish'] === 'matte_laminated' ? 'Smooth Matte' : 'Writable Uncoated'}
                    </p>
                  </div>
                ) : isWeddingInvite ? (
                  // Wedding & Event Invite (5x7 in / 127x178mm)
                  <div className="w-44 h-60 bg-white/10 backdrop-blur-md border border-amber-300/40 text-white p-5 rounded-sm flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center border-b border-amber-200/30 pb-2">
                      <span className="text-[9px] font-mono tracking-widest text-amber-200 uppercase">5×7 in &bull; 127×178 mm</span>
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    </div>
                    <div className="text-center py-4">
                      <span className="text-xs font-black tracking-widest text-amber-200 uppercase block">Luxury Invite</span>
                      <span className="text-[10px] text-white/75">
                        {selectedOptions['finish'] === 'gold_foil_envelope' ? 'Gold Foil + Envelope' : 'Standard CMYK'}
                      </span>
                    </div>
                    <p className="text-[10px] text-amber-100/80">
                      {selectedOptions['paper'] === '350gsm_metallic' ? '350 GSM Metallic' : '350 GSM Textured'}
                    </p>
                  </div>
                ) : isBillBook ? (
                  // Custom Bill Book Preview with 3mm bleed & 12mm binding/perforation margin
                  <div
                    className={`bg-white/10 backdrop-blur-md border border-emerald-300/40 text-white rounded-sm flex relative overflow-hidden shadow-2xl transition-all duration-300 ${
                      billBookSize === 'a4' ? 'w-52 h-72' : 'w-48 h-64'
                    } ${billBookBindingEdge === 'top' ? 'flex-col' : 'flex-row'}`}
                  >
                    {/* 3mm Bleed indicator */}
                    <div className="absolute inset-1 border border-dashed border-emerald-400/40 pointer-events-none rounded-xs" />

                    {/* 12mm Binding & Perforation Margin */}
                    <div
                      className={`bg-emerald-950/70 border-emerald-400/60 flex items-center justify-center shrink-0 ${
                        billBookBindingEdge === 'top'
                          ? 'h-8 w-full border-b-2 border-dashed'
                          : 'w-8 h-full border-r-2 border-dashed'
                      }`}
                    >
                      <span
                        className={`text-[7px] font-mono uppercase tracking-wider text-emerald-300 whitespace-nowrap ${
                          billBookBindingEdge === 'left' ? '-rotate-90' : ''
                        }`}
                      >
                        12mm Bind &amp; Perf
                      </span>
                    </div>

                    {/* Printable Bill Area */}
                    <div className="flex-1 p-3.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
                        <span className="text-[9px] font-mono text-emerald-300 uppercase">
                          {billBookSize.toUpperCase()} &bull; {billBookCopyType}
                        </span>
                        <ReceiptText className="w-3.5 h-3.5 text-emerald-400" />
                      </div>
                      <div className="space-y-1.5 my-auto">
                        <div className="flex justify-between items-center text-[9px] font-mono text-amber-200">
                          <span>NO.</span>
                          <span className="bg-amber-400/20 border border-amber-300/40 px-1.5 py-0.5 rounded">
                            {serialRangeStart}
                          </span>
                        </div>
                        <div className="h-1.5 w-3/4 bg-white/30 rounded" />
                        <div className="h-1.5 w-full bg-white/20 rounded" />
                        <div className="h-1.5 w-5/6 bg-white/20 rounded" />
                      </div>
                      <div className="text-[9px] text-emerald-100/80 border-t border-white/15 pt-1.5">
                        <div className="font-bold truncate">{billBookSets} Sets ({billBookTotalSheets} Sheets)</div>
                        <div className="text-[8px] text-emerald-300/80">Tear-off Perforated &bull; +3mm Bleed</div>
                      </div>
                    </div>
                  </div>
                ) : isSampleKit ? (
                  // Paper & Finish Sample Kit
                  <div className="w-56 h-48 bg-white/10 backdrop-blur-md border border-emerald-400/40 text-white p-5 rounded-xl flex flex-col justify-between shadow-2xl transition-all duration-300">
                    <div className="flex justify-between items-center">
                      <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">Swatch Pack</span>
                      <PackageCheck className="w-4 h-4 text-emerald-300" />
                    </div>
                    <div className="space-y-1.5 text-[10px] text-emerald-100/85">
                      <div>&bull; 350 GSM Artboard &amp; Velvet Matte</div>
                      <div>&bull; Textured &amp; Metallic Invite Stock</div>
                      <div>&bull; Waterproof PVC Vinyl Stickers</div>
                    </div>
                    <p className="text-xs font-extrabold text-emerald-300">₹199 Credited on 1st Order</p>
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
                  <span className="font-bold text-gray-800">
                    {isBillBook
                      ? `12 mm ${billBookBindingEdge} bind`
                      : `${product.spec?.safety_margin_mm || 3} mm inward`}
                  </span>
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
              {isBillBook && (
                <div className="space-y-6 border-b border-gray-100 pb-6">
                  {/* Size */}
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                      1. Book Size
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        { value: 'a5', label: 'A5 (148 × 210 mm)', sub: 'Standard compact invoice / receipt' },
                        { value: 'a4', label: 'A4 (210 × 297 mm)', sub: 'Full-size tax invoice / challan' },
                      ].map((opt) => {
                        const isSelected = billBookSize === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              if (opt.value === billBookSize) return;
                              setSelectedOptions((prev) => ({ ...prev, size: opt.value }));
                              if (uploadedFile || editorDocument || fallbackArtwork || backArtwork) {
                                clearArtworkAttachment(
                                  `Book size changed to ${opt.value.toUpperCase()}. Please re-upload or redesign artwork for the new dimensions.`,
                                );
                              }
                            }}
                            className={`p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between ${
                              isSelected
                                ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                : 'bg-white border-gray-200 hover:border-gray-300 hover:bg-gray-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-gray-900">{opt.label}</span>
                              {isSelected && (
                                <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </div>
                              )}
                            </div>
                            <span className="text-[10px] text-gray-500">{opt.sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Copy Type */}
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                      2. Copy Type (Paper &amp; NCR Copies)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        {
                          value: 'single',
                          label: 'Single Copy (1+0)',
                          sub: '70 GSM Maplitho (White), all sheets perforated',
                          defaultSets: '100',
                        },
                        {
                          value: 'duplicate',
                          label: 'Duplicate (1+1)',
                          sub: 'Carbonless NCR (~55 GSM: White + Yellow)',
                          defaultSets: '100',
                        },
                        {
                          value: 'triplicate',
                          label: 'Triplicate (1+2)',
                          sub: 'Carbonless NCR (~55 GSM: White + Pink + Yellow)',
                          defaultSets: '50',
                        },
                      ].map((opt) => {
                        const isSelected = billBookCopyType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                copyType: opt.value,
                                setsPerBook: opt.defaultSets,
                              }))
                            }
                            className={`p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between ${
                              isSelected
                                ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                : 'bg-white border-gray-200 hover:border-gray-300 hover:bg-gray-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-gray-900">{opt.label}</span>
                              {isSelected && (
                                <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </div>
                              )}
                            </div>
                            <span className="text-[10px] text-gray-500 leading-snug">{opt.sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bills / Sets per Book */}
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                      3. Bills / Sets per Book
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { value: '50', label: '50 Sets' },
                        { value: '100', label: '100 Sets' },
                      ].map((opt) => {
                        const isSelected = String(billBookSets) === opt.value;
                        const showStandardTag = billBookCopyType === 'triplicate' && opt.value === '50';
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({ ...prev, setsPerBook: opt.value }))
                            }
                            className={`p-3.5 rounded-xl text-left border transition-all flex items-center justify-between ${
                              isSelected
                                ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                : 'bg-white border-gray-200 hover:border-gray-300 hover:bg-gray-50/50'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-gray-900">{opt.label}</span>
                              {showStandardTag && (
                                <span className="text-[9px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-200">
                                  Standard: 50 sets
                                </span>
                              )}
                            </div>
                            {isSelected && (
                              <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2.5 text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-100 rounded-lg px-3 py-2 font-medium">
                      {billBookSets} bills/book &middot;{' '}
                      {billBookCopyType === 'single'
                        ? `Single Copy (1+0 Maplitho) = ${billBookTotalSheets} physical sheets (All sheets perforated)`
                        : billBookCopyType === 'duplicate'
                        ? `Duplicate (1+1 NCR) = ${billBookTotalSheets} physical sheets (Original perforated, copy stays bound)`
                        : `Triplicate (1+2 NCR) = ${billBookTotalSheets} physical sheets (First 2 perforated, 3rd copy stays bound)`}
                    </p>
                  </div>

                  {/* Print Color & Binding Edge */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                        4. Print Color
                      </label>
                      <div className="space-y-2">
                        {[
                          { value: 'single_color', label: 'Single Color (Black/Blue)' },
                          { value: 'full_color', label: 'Full Color (CMYK)' },
                        ].map((opt) => {
                          const isSelected = (selectedOptions['printColor'] || 'single_color') === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setSelectedOptions((prev) => ({ ...prev, printColor: opt.value }))
                              }
                              className={`w-full p-3 rounded-xl text-left border transition-all flex items-center justify-between ${
                                isSelected
                                  ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                  : 'bg-white border-gray-200 hover:border-gray-300'
                              }`}
                            >
                              <span className="text-xs font-bold text-gray-900">{opt.label}</span>
                              {isSelected && (
                                <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-3">
                        5. Binding Edge
                      </label>
                      <div className="space-y-2">
                        {[
                          { value: 'left', label: 'Left Edge Binding' },
                          { value: 'top', label: 'Top Edge Binding' },
                        ].map((opt) => {
                          const isSelected = billBookBindingEdge === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() =>
                                setSelectedOptions((prev) => ({ ...prev, bindingEdge: opt.value }))
                              }
                              className={`w-full p-3 rounded-xl text-left border transition-all flex items-center justify-between ${
                                isSelected
                                  ? 'bg-emerald-50/60 border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                                  : 'bg-white border-gray-200 hover:border-gray-300'
                              }`}
                            >
                              <span className="text-xs font-bold text-gray-900">{opt.label}</span>
                              {isSelected && (
                                <div className="w-4 h-4 rounded-full bg-emerald-700 text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Starting Serial Number & Continuous Range Preview */}
                  <div>
                    <label
                      htmlFor="starting-serial-input"
                      className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-2"
                    >
                      6. Starting Serial Number
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <input
                        id="starting-serial-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={8}
                        value={selectedOptions['startingSerialNumber'] ?? '001'}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 8);
                          setSelectedOptions((prev) => ({
                            ...prev,
                            startingSerialNumber: digitsOnly,
                          }));
                        }}
                        placeholder="001"
                        className="w-full sm:w-40 px-3.5 py-2.5 rounded-xl border border-gray-300 font-mono text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                      />
                      <div className="flex-1 text-xs bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-gray-700">
                        {isSerialValid ? (
                          <span>
                            {quantity} {quantity === 1 ? 'book' : 'books'} &times; {billBookSets} sets &rarr;{' '}
                            <strong className="text-emerald-800 font-mono">
                              Serials {serialRangeStart} to {serialRangeEnd}
                            </strong>
                          </span>
                        ) : (
                          <span className="text-rose-600 font-semibold">
                            Enter 1–8 digits (e.g. 001)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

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
                {fixedQuantity === 1 ? (
                  <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 block">
                        Fixed Sample Pack Quantity
                      </span>
                      <span className="text-xs text-emerald-700">
                        Includes full paper &amp; finish swatch set + ₹199 credit voucher
                      </span>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-[#173424] text-white text-xs font-bold">
                      1 Kit
                    </span>
                  </div>
                ) : (
                  <>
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
                  </>
                )}
              </div>
            </div>

            {/* Print-Ready Artwork Upload OR In-Browser Design Editor */}
            {!requiresArtwork ? (
              <div className="bg-white rounded-2xl border border-emerald-200 p-6 sm:p-8 shadow-xs">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
                    <PackageCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">
                      No Artwork Upload Required
                    </h3>
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                      This Paper &amp; Finish Sample Kit ships pre-packed with physical swatches of our 350 GSM artboard, velvet matte laminate, textured &amp; metallic invite stocks, and waterproof PVC vinyl stickers. Your ₹199 is credited back on your first production order.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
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
            )}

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
                    {quantity.toLocaleString()} {isBillBook ? (quantity === 1 ? 'book' : 'books') : 'units'}
                  </span>
                  {calcResult?.total_weight_g && (
                    <span className="text-[11px] font-semibold text-emerald-700 block mt-0.5">
                      Est. Weight:{' '}
                      {calcResult.total_weight_g >= 1000
                        ? `${(calcResult.total_weight_g / 1000).toFixed(2)} kg`
                        : `${calcResult.total_weight_g} g`}
                    </span>
                  )}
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
          trimWidthMm={activeDimensions.trimWidthMm}
          trimHeightMm={activeDimensions.trimHeightMm}
          bleedMm={activeDimensions.bleedMm}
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
            dimensions={activeDimensions}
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
