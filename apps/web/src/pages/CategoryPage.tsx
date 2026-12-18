import { useState, useEffect } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { 
  Layers, 
  ArrowRight, 
  PackageOpen, 
  Sparkles, 
  Boxes, 
  ArrowLeft,
  Filter,
  FileText,
  Mail
} from 'lucide-react';

interface Product {
  id: string;
  category: string;
  name: string;
  slug: string;
  base_price: string;
  active: boolean;
  trimWidthMm?: number | null;
  trimHeightMm?: number | null;
  bleedMm?: number | null;
  spec?: any;
}

const CATEGORY_TITLES: Record<string, { title: string; subtitle: string }> = {
  visiting_cards: {
    title: 'Visiting Cards',
    subtitle: 'Commercial heavyweight business cards with precision die-cut shapes, tactile lamination, and volume wholesale pricing.',
  },
  stationery_letterheads: {
    title: 'Stationery & Letterheads',
    subtitle: 'Executive corporate stationery, watermarked stocks, and A4 letterheads crafted for high-end professional correspondence.',
  },
  marketing_flyers: {
    title: 'Marketing Flyers & Leaflets',
    subtitle: 'High-impact full-color promotional flyers on premium gloss and art paper stocks, engineered for wholesale distribution.',
  },
  marketing: {
    title: 'Direct Marketing & Brochures',
    subtitle: 'High-impact tri-fold brochures and promotional print collateral on calibrated 170 and 250 GSM art papers.',
  },
  envelopes: {
    title: 'Executive Envelopes',
    subtitle: 'DL business envelopes with peel & seal adhesive strips and optional address window die-cuts.',
  },
  packaging_labels: {
    title: 'Packaging & Labels',
    subtitle: 'Custom waterproof PVC vinyl stickers, chromo labels, and heavyweight A6 thank-you insert cards for D2C brands.',
  },
  events_invitations: {
    title: 'Events & Invitations',
    subtitle: 'Luxury heavyweight wedding and event invitations on textured and metallic stocks with optional gold foil.',
  },
  sample_kits: {
    title: 'Paper & Finish Sample Kits',
    subtitle: 'Physical swatch packs featuring our 350 GSM artboard, velvet matte, textured invite stock, and vinyl stickers.',
  },
};

export default function CategoryPage() {
  const { category: paramCategory } = useParams<{ category?: string }>();
  const location = useLocation();

  // Resolve category slug
  const activeCategory = paramCategory
    ? paramCategory.replace(/-/g, '_')
    : location.pathname.includes('visiting-cards')
    ? 'visiting_cards'
    : 'visiting_cards';

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const categoryMeta = CATEGORY_TITLES[activeCategory] || {
    title: activeCategory.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    subtitle: 'Commercial printing products and precision print specifications.',
  };

  useEffect(() => {
    let isMounted = true;
    setLoading(true);

    const fetchCategoryProducts = async () => {
      try {
        const res = await fetch(`/api/v1/products?category=${encodeURIComponent(activeCategory)}`);
        if (res.ok) {
          const data: Product[] = await res.json();
          if (isMounted) {
            // Strictly enforce: only render products belonging to this category
            const filtered = Array.isArray(data)
              ? data.filter((p) => p.category === activeCategory && p.active)
              : [];
            setProducts(filtered);
          }
        } else {
          // If the backend returns 400 (e.g. category not in enum) or 404,
          // treat as a clean empty category instead of throwing an error.
          if (isMounted) {
            setProducts([]);
          }
        }
      } catch (err) {
        // Network resilience: fail gracefully to empty state
        if (isMounted) {
          setProducts([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchCategoryProducts();

    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  return (
    <div className="py-10 bg-gray-50 min-h-full">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb Navigation */}
        <div className="flex items-center gap-2 text-xs text-gray-500 mb-6">
          <Link to="/" className="hover:text-gray-900 transition-colors">
            Home
          </Link>
          <span>/</span>
          <span className="font-semibold text-gray-800">{categoryMeta.title}</span>
        </div>

        {/* Category Header */}
        <div className="bg-white rounded-2xl border border-gray-200 p-8 mb-8 shadow-xs relative overflow-hidden">
          <div className="max-w-3xl relative z-10">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md mb-3 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>Commercial Catalog</span>
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight mb-3">
              {categoryMeta.title}
            </h1>
            <p className="text-sm text-gray-600 leading-relaxed max-w-2xl">
              {categoryMeta.subtitle}
            </p>
          </div>
          <div className="absolute right-6 top-1/2 -translate-y-1/2 opacity-5 pointer-events-none hidden md:block">
            <Layers className="w-64 h-64 text-gray-900" />
          </div>
        </div>

        {/* Category Filter Switcher */}
        <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-8 text-xs font-semibold">
          <div className="flex items-center gap-1 text-gray-400 mr-2 shrink-0">
            <Filter className="w-3.5 h-3.5" />
            <span>Categories:</span>
          </div>
          <Link
            to="/visiting-cards"
            className={`px-3.5 py-2 rounded-lg transition-colors shrink-0 ${
              activeCategory === 'visiting_cards'
                ? 'bg-[#173424] text-white shadow-xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            Visiting Cards
          </Link>
          <Link
            to="/category/stationery_letterheads"
            className={`px-3.5 py-2 rounded-lg transition-colors shrink-0 ${
              activeCategory === 'stationery_letterheads'
                ? 'bg-[#173424] text-white shadow-xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            Letterheads
          </Link>
          <Link
            to="/category/marketing_flyers"
            className={`px-3.5 py-2 rounded-lg transition-colors shrink-0 ${
              activeCategory === 'marketing_flyers'
                ? 'bg-[#173424] text-white shadow-xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            Marketing Flyers
          </Link>
          <Link
            to="/category/envelopes"
            className={`px-3.5 py-2 rounded-lg transition-colors shrink-0 ${
              activeCategory === 'envelopes'
                ? 'bg-[#173424] text-white shadow-xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            Envelopes
          </Link>
          <Link
            to="/category/packaging_labels"
            className={`px-3.5 py-2 rounded-lg transition-colors shrink-0 ${
              activeCategory === 'packaging_labels'
                ? 'bg-[#173424] text-white shadow-xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            Packaging & Labels
          </Link>
        </div>

        {/* Product Grid or Clean Empty State */}
        {loading ? (
          /* Loading Skeletons */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-gray-200 p-6 animate-pulse">
                <div className="w-full h-44 bg-gray-100 rounded-xl mb-4"></div>
                <div className="h-5 w-3/4 bg-gray-200 rounded mb-2"></div>
                <div className="h-4 w-1/2 bg-gray-100 rounded mb-4"></div>
                <div className="h-9 bg-gray-100 rounded-lg"></div>
              </div>
            ))}
          </div>
        ) : products.length > 0 ? (
          /* Product Grid */
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs text-gray-500 font-medium">
                Showing <strong className="text-gray-900">{products.length}</strong> active product{products.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {products.map((product) => {
                const isVisitingCard = product.category === 'visiting_cards';
                const isLetterhead = product.category === 'stationery_letterheads';
                const isFlyer = product.category === 'marketing_flyers';
                const isEnvelope = product.category === 'envelopes';

                const targetUrl = isVisitingCard
                  ? `/visiting-cards/${product.slug}`
                  : `/category/${product.category}/${product.slug}`;

                const minBatch = isVisitingCard ? '1,000 units' : '500 units';
                const unitLabel = isVisitingCard ? 'card' : isEnvelope ? 'env' : 'unit';

                return (
                  <div
                    key={product.id}
                    className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col group"
                  >
                    {/* Visual Card Preview Header */}
                    <div className="bg-gradient-to-br from-gray-900 via-[#173424] to-[#0f2318] p-8 flex items-center justify-center relative overflow-hidden">
                      <div className="w-44 h-28 bg-white/10 backdrop-blur-xs border border-white/20 rounded-lg p-3 text-white flex flex-col justify-between shadow-lg group-hover:scale-105 transition-transform duration-300">
                        <div className="flex justify-between items-center">
                          <span className="text-[9px] font-mono tracking-widest text-emerald-300 uppercase">
                            {product.trimWidthMm && product.trimHeightMm
                              ? `${product.trimWidthMm}x${product.trimHeightMm} mm`
                              : 'Press Ready'}
                          </span>
                          {isLetterhead ? (
                            <FileText className="w-3.5 h-3.5 text-emerald-400" />
                          ) : isEnvelope ? (
                            <Mail className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Layers className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-extrabold tracking-tight truncate">{product.name}</p>
                          <p className="text-[9px] text-gray-300">
                            {product.spec?.substrate || 'Commercial Offset Spec'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-6 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h3 className="font-bold text-lg text-gray-900 group-hover:text-emerald-800 transition-colors">
                            {product.name}
                          </h3>
                          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded shrink-0">
                            From &#8377;{parseFloat(product.base_price).toFixed(2)}/{unitLabel}
                          </span>
                        </div>

                        <p className="text-xs text-gray-500 leading-relaxed mb-4">
                          {isLetterhead
                            ? 'Watermarked executive corporate bond paper with high-opacity offset print fidelity.'
                            : isFlyer
                            ? 'Vibrant promotional gloss art paper with 3mm bleed proofing for direct-mail campaigns.'
                            : isEnvelope
                            ? 'Executive business envelopes with precision peel & seal adhesive strips.'
                            : 'Industrial offset & digital runs with custom die-cutting, UV finishes, and live tiered calculation.'}
                        </p>

                        <div className="space-y-1.5 text-[11px] text-gray-600 mb-6 bg-gray-50 p-3 rounded-lg border border-gray-100">
                          <div className="flex items-center gap-2">
                            <Boxes className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>Minimum batch: {minBatch}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>
                              {isLetterhead
                                ? '100 / 120 GSM Executive Bond'
                                : isFlyer
                                ? '130 / 170 GSM Gloss Art'
                                : isEnvelope
                                ? '100 GSM Royal Maplitho'
                                : 'Die-cut shapes & 350 GSM Artboard'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <Link
                        to={targetUrl}
                        className="w-full inline-flex items-center justify-center gap-2 text-xs font-bold bg-[#173424] hover:bg-[#122b1d] text-white py-3 px-4 rounded-xl transition-colors shadow-xs"
                      >
                        <span>Configure & Order</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Clean Empty State (Acceptance Criteria: empty category shows clean empty state, not an error) */
          <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center max-w-xl mx-auto shadow-xs">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-4">
              <PackageOpen className="w-8 h-8 text-emerald-600" />
            </div>

            <h2 className="text-xl font-bold text-gray-900 mb-2">
              No Products in this Category Yet
            </h2>

            <p className="text-xs text-gray-500 leading-relaxed mb-6">
              Our in-house printing press is currently calibrating die-lines and pricing matrices for <strong className="text-gray-700">{categoryMeta.title}</strong>. This category will launch in our next production batch.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to="/visiting-cards"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 text-xs font-bold bg-[#173424] hover:bg-[#122b1d] text-white py-2.5 px-5 rounded-xl transition-colors shadow-xs"
              >
                <span>Browse Visiting Cards</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 py-2.5 px-4 rounded-xl hover:bg-gray-100 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Home</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
