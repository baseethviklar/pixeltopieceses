import { useState, useEffect, useId } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  ShieldCheck, 
  Truck, 
  Zap, 
  ArrowLeft, 
  FileText, 
  Lock, 
  Building2, 
  AlertCircle, 
  CheckCircle2, 
  Loader2, 
  LogIn, 
  ArrowRight,
  ShoppingBag
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { CartItem } from '../context/CartContext';
import PaymentModal, { type ActiveOrderInfo } from '../components/PaymentModal';

interface QuoteResponse {
  subtotal: number;
  itemCount: number;
  shippingMethod: 'standard' | 'express';
  shippingFee: number;
  isFreeShipping: boolean;
  gstRate: number;
  gstAmount: number;
  grandTotal: number;
  pincode: string;
  gstin?: string | null;
}

export default function CheckoutPage() {
  const { customer, login } = useAuth();
  const { items, subtotal, loading: cartLoading, refreshCart, clearCart } = useCart();
  const navigate = useNavigate();

  // Unique accessible IDs for inputs
  const fullNameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const addressLine1Id = useId();
  const addressLine2Id = useId();
  const cityId = useId();
  const stateId = useId();
  const pincodeId = useId();
  const gstinId = useId();
  const loginEmailId = useId();
  const loginPasswordId = useId();

  // Form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('Bangalore');
  const [stateName, setStateName] = useState('Karnataka');
  const [pincode, setPincode] = useState('560001');
  const [gstin, setGstin] = useState('');
  const [shippingMethod, setShippingMethod] = useState<'standard' | 'express'>('standard');

  // Inline auth state for guest checkout
  const [showInlineLogin, setShowInlineLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);

  // Quote & Calculation state
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Form validation errors
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [createOrderError, setCreateOrderError] = useState<string | null>(null);

  // Payment modal state
  const [activeOrder, setActiveOrder] = useState<ActiveOrderInfo | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Set document title
  useEffect(() => {
    document.title = 'Checkout & Delivery | PixelToPieces Commercial Press';
  }, []);

  // Autofill email and name if authenticated customer exists
  useEffect(() => {
    if (customer) {
      if (!email) setEmail(customer.email);
      if (!fullName && customer.name) setFullName(customer.name);
    }
  }, [customer]);

  // Live Quote Fetcher
  useEffect(() => {
    if (items.length === 0) return;

    let isMounted = true;
    const fetchQuote = async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const cleanPin = pincode.trim() || '560001';
        if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
          setQuoting(false);
          return;
        }

        const res = await fetch('/api/v1/checkout/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            shippingMethod,
            pincode: cleanPin,
            gstin: gstin.trim() ? gstin.trim().toUpperCase() : undefined,
          }),
        });

        const data = await res.json();
        if (res.ok && isMounted) {
          setQuote(data);
        } else if (isMounted) {
          setQuoteError(data.error || 'Failed to calculate quote');
        }
      } catch (err: any) {
        if (isMounted) {
          setQuoteError(err.message || 'Network error fetching quote');
        }
      } finally {
        if (isMounted) {
          setQuoting(false);
        }
      }
    };

    const timer = setTimeout(fetchQuote, 250);
    return () => {
      clearTimeout(timer);
      isMounted = false;
    };
  }, [items, shippingMethod, pincode, gstin]);

  // Handle Inline Login & Cart Merge
  const handleInlineLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);

    try {
      await login(loginEmail, loginPassword);
      setLoginSuccess(true);
      setShowInlineLogin(false);
      await refreshCart();
    } catch (err: any) {
      setLoginError(err.message || 'Invalid email or password');
    } finally {
      setLoggingIn(false);
    }
  };

  // Validate form
  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    if (!fullName.trim() || fullName.trim().length < 2) {
      errors.fullName = 'Full name is required (min 2 characters)';
    }

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Valid work email is required';
    }

    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      errors.phone = 'Valid 10-digit phone number is required';
    }

    if (!addressLine1.trim() || addressLine1.trim().length < 5) {
      errors.addressLine1 = 'Street address / unit is required';
    }

    if (!city.trim()) {
      errors.city = 'City is required';
    }

    if (!stateName.trim()) {
      errors.state = 'State is required';
    }

    if (!pincode.trim() || !/^[1-9][0-9]{5}$/.test(pincode.trim())) {
      errors.pincode = 'Valid 6-digit Indian PIN code required';
    }

    if (gstin.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(gstin.trim())) {
      errors.gstin = 'Invalid GSTIN format (e.g. 29AAAAA0000A1Z5)';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleContinueToPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      return;
    }

    setSubmitting(true);
    setCreateOrderError(null);

    try {
      const res = await fetch('/api/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerName: fullName.trim(),
          customerEmail: email.trim(),
          customerPhone: phone.trim(),
          shippingAddress: {
            street: addressLine1.trim(),
            landmark: addressLine2.trim() || undefined,
            city: city.trim(),
            state: stateName.trim(),
            pincode: pincode.trim(),
            gstin: gstin.trim() ? gstin.trim().toUpperCase() : undefined,
          },
          shippingMethod,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to initialize order');
      }

      setActiveOrder({
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        grandTotal: data.grandTotal,
        customerName: data.customerName,
        customerEmail: data.customerEmail,
      });
      setIsPaymentModalOpen(true);
    } catch (err: any) {
      setCreateOrderError(err.message || 'Error creating order');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentSuccess = async (orderId: string) => {
    await clearCart();
    setIsPaymentModalOpen(false);
    navigate(`/order-confirmed/${orderId}`);
  };

  if (cartLoading) {
    return (
      <div className="max-w-7xl mx-auto py-20 px-4 sm:px-6 lg:px-8 text-center">
        <div className="inline-flex items-center gap-3 bg-white p-6 rounded-2xl border border-gray-200 shadow-xs">
          <Loader2 className="w-5 h-5 text-emerald-700 animate-spin" />
          <span className="text-sm font-semibold text-gray-700">Loading checkout...</span>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-20 px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-3xl border border-gray-200 p-10 sm:p-14 text-center shadow-xs">
          <div className="w-20 h-20 bg-emerald-50 text-emerald-700 rounded-3xl flex items-center justify-center mx-auto mb-5 border border-emerald-100 shadow-inner">
            <ShoppingBag className="w-10 h-10 stroke-[1.5]" />
          </div>
          <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight mb-2">
            No items in checkout
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 max-w-sm mx-auto mb-6">
            Your production cart is currently empty. Configure your commercial print order before proceeding to checkout.
          </p>
          <Link
            to="/visiting-cards"
            className="inline-flex items-center gap-2 bg-[#173424] hover:bg-[#122b1d] text-white text-xs sm:text-sm font-bold py-3 px-6 rounded-xl transition-all shadow-md shadow-emerald-950/20"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Catalog</span>
          </Link>
        </div>
      </div>
    );
  }

  const isImageArtwork = (fileId: string) => {
    const lower = fileId.toLowerCase();
    return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  };

  return (
    <div className="max-w-7xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      {/* Header & Breadcrumb */}
      <div className="mb-8">
        <Link
          to="/cart"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-emerald-700 transition-colors mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Cart</span>
        </Link>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
          Commercial Checkout &amp; Dispatch
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          Precision offset run for Bangalore facility &bull; Step 4 of 5
        </p>
      </div>

      {createOrderError && (
        <div className="mb-8 p-5 bg-rose-50 border border-rose-300 rounded-2xl flex items-center gap-3 text-sm text-rose-900 shadow-sm animate-in fade-in">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <div className="flex-1 font-semibold">{createOrderError}</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Delivery Form & Inline Auth */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* 1. Account / Guest Status Banner */}
          <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs">
            {customer ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-sm">
                    {customer.email.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                      Commercial Account
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-gray-900">
                      {customer.email} {customer.name && `(${customer.name})`}
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Cart Merged &amp; Synced
                </span>
              </div>
            ) : (
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                      Checkout Mode
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-gray-800">
                      Checking out as <span className="text-emerald-700">Guest</span>
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Have a corporate account? Log in to merge this cart into your account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInlineLogin(!showInlineLogin)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 rounded-xl transition-colors self-start sm:self-auto"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{showInlineLogin ? 'Close Login' : 'Log In & Merge Cart'}</span>
                  </button>
                </div>

                {/* Inline Login Form */}
                {showInlineLogin && (
                  <form onSubmit={handleInlineLogin} className="mt-4 pt-4 border-t border-gray-100 space-y-3">
                    <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                      Account Login &amp; Cart Synchronization
                    </h3>

                    {loginError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                        <span>{loginError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor={loginEmailId} className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Email Address
                        </label>
                        <input
                          id={loginEmailId}
                          type="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          required
                          placeholder="client@company.com"
                          className="w-full text-xs p-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                      <div>
                        <label htmlFor={loginPasswordId} className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Password
                        </label>
                        <input
                          id={loginPasswordId}
                          type="password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          required
                          placeholder="••••••••"
                          className="w-full text-xs p-2.5 border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-600"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowInlineLogin(false)}
                        className="text-xs text-gray-500 hover:text-gray-700 px-3 py-1.5"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={loggingIn}
                        className="bg-[#173424] hover:bg-[#122b1d] text-white text-xs font-bold px-4 py-1.5 rounded-lg flex items-center gap-2 disabled:opacity-50"
                      >
                        {loggingIn && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Log In &amp; Merge</span>
                      </button>
                    </div>
                  </form>
                )}

                {loginSuccess && (
                  <div className="mt-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Logged in successfully! Guest cart has merged into your account.</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Delivery & Contact Details Form */}
          <form id="checkout-form" onSubmit={handleContinueToPayment} className="space-y-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-7 shadow-xs space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-base font-bold text-gray-900 tracking-tight">
                  1. Delivery Contact &amp; Shipping Address
                </h2>
                <p className="text-xs text-gray-500">
                  Where should our Heidelberg press facility ship your packaged card batches?
                </p>
              </div>

              {/* Contact Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor={fullNameId} className="block text-xs font-bold text-gray-700 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id={fullNameId}
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className={`w-full text-xs p-3 border rounded-xl focus:outline-none transition-colors ${
                      formErrors.fullName ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                    }`}
                  />
                  {formErrors.fullName && (
                    <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                      {formErrors.fullName}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor={emailId} className="block text-xs font-bold text-gray-700 mb-1">
                    Work Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id={emailId}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ramesh@studio.in"
                    className={`w-full text-xs p-3 border rounded-xl focus:outline-none transition-colors ${
                      formErrors.email ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                    }`}
                  />
                  {formErrors.email && (
                    <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                      {formErrors.email}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor={phoneId} className="block text-xs font-bold text-gray-700 mb-1">
                    Mobile Phone (+91) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id={phoneId}
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    maxLength={10}
                    className={`w-full text-xs p-3 border rounded-xl focus:outline-none transition-colors ${
                      formErrors.phone ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                    }`}
                  />
                  {formErrors.phone && (
                    <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                      {formErrors.phone}
                    </span>
                  )}
                </div>
              </div>

              {/* Address Lines */}
              <div className="space-y-4 pt-1">
                <div>
                  <label htmlFor={addressLine1Id} className="block text-xs font-bold text-gray-700 mb-1">
                    Street Address &amp; Industrial/Commercial Estate <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id={addressLine1Id}
                    type="text"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder="Plot 42, Peenya Industrial Area, 3rd Phase"
                    className={`w-full text-xs p-3 border rounded-xl focus:outline-none transition-colors ${
                      formErrors.addressLine1 ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                    }`}
                  />
                  {formErrors.addressLine1 && (
                    <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                      {formErrors.addressLine1}
                    </span>
                  )}
                </div>

                <div>
                  <label htmlFor={addressLine2Id} className="block text-xs font-bold text-gray-700 mb-1">
                    Landmark / Floor / Suite (Optional)
                  </label>
                  <input
                    id={addressLine2Id}
                    type="text"
                    value={addressLine2}
                    onChange={(e) => setAddressLine2(e.target.value)}
                    placeholder="Opposite Bangalore Precision Tools"
                    className="w-full text-xs p-3 border border-gray-300 rounded-xl focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor={cityId} className="block text-xs font-bold text-gray-700 mb-1">
                      City <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id={cityId}
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Bangalore"
                      className="w-full text-xs p-3 border border-gray-300 rounded-xl focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label htmlFor={stateId} className="block text-xs font-bold text-gray-700 mb-1">
                      State <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id={stateId}
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Karnataka"
                      className="w-full text-xs p-3 border border-gray-300 rounded-xl focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label htmlFor={pincodeId} className="block text-xs font-bold text-gray-700 mb-1">
                      PIN Code <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id={pincodeId}
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="560001"
                      maxLength={6}
                      className={`w-full text-xs p-3 border rounded-xl focus:outline-none transition-colors font-mono ${
                        formErrors.pincode ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                      }`}
                    />
                    {formErrors.pincode && (
                      <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                        {formErrors.pincode}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* GSTIN Field */}
              <div className="pt-2 border-t border-gray-100">
                <label htmlFor={gstinId} className="block text-xs font-bold text-gray-700 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Business GSTIN (Optional)</span>
                  </span>
                  <span className="text-[10px] text-gray-400 font-normal">
                    18% GST Input Tax Credit
                  </span>
                </label>
                <input
                  id={gstinId}
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="e.g. 29AAAAA0000A1Z5"
                  maxLength={15}
                  className={`w-full text-xs p-3 border rounded-xl focus:outline-none font-mono uppercase tracking-wider ${
                    formErrors.gstin ? 'border-rose-400 bg-rose-50/20' : 'border-gray-300 focus:border-emerald-600'
                  }`}
                />
                {formErrors.gstin && (
                  <span className="text-[10px] text-rose-500 font-semibold mt-1 block">
                    {formErrors.gstin}
                  </span>
                )}
                <p className="text-[11px] text-gray-400 mt-1">
                  Tax invoice will be issued with this GSTIN for commercial reconciliation.
                </p>
              </div>
            </div>

            {/* 3. Dispatch & Shipping Method Selection */}
            <div className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-7 shadow-xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-base font-bold text-gray-900 tracking-tight">
                  2. Dispatch &amp; Freight Method
                </h2>
                <p className="text-xs text-gray-500">
                  Industrial courier routes dispatched from our central Heidelberg plant in Bangalore.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Standard Freight */}
                <label
                  className={`border-2 rounded-2xl p-4.5 flex items-start gap-3.5 cursor-pointer transition-all ${
                    shippingMethod === 'standard'
                      ? 'border-emerald-700 bg-emerald-50/30 shadow-xs'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="shipping"
                    value="standard"
                    checked={shippingMethod === 'standard'}
                    onChange={() => setShippingMethod('standard')}
                    className="mt-1 text-emerald-700 focus:ring-emerald-700"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-emerald-700" />
                        <span>Standard Commercial Freight</span>
                      </span>
                      <span className="text-xs font-extrabold text-gray-900">
                        {subtotal >= 3000 ? (
                          <span className="text-emerald-700 uppercase text-[11px]">Free</span>
                        ) : (
                          <>&#8377;150</>
                        )}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Estimated delivery: 3-5 business days post plate proofing.
                    </p>
                    {subtotal < 3000 && (
                      <span className="text-[10px] text-emerald-700 font-semibold block mt-1">
                        Add &#8377;{(3000 - subtotal).toLocaleString()} more for FREE shipping!
                      </span>
                    )}
                  </div>
                </label>

                {/* Express Dispatch */}
                <label
                  className={`border-2 rounded-2xl p-4.5 flex items-start gap-3.5 cursor-pointer transition-all ${
                    shippingMethod === 'express'
                      ? 'border-emerald-700 bg-emerald-50/30 shadow-xs'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="shipping"
                    value="express"
                    checked={shippingMethod === 'express'}
                    onChange={() => setShippingMethod('express')}
                    className="mt-1 text-emerald-700 focus:ring-emerald-700"
                  />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-500" />
                        <span>Express Press Priority</span>
                      </span>
                      <span className="text-xs font-extrabold text-gray-900">
                        &#8377;350
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Fast-track Heidelberg press scheduling: 1-2 business days.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          </form>
        </div>

        {/* Right Column: Sticky Order Summary & Pricing Quote */}
        <div className="lg:col-span-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-xs sticky top-24 space-y-6">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-base font-bold text-gray-900 tracking-tight">
                Order Summary
              </h2>
              <span className="text-xs text-gray-400 font-semibold">
                {items.length} {items.length === 1 ? 'batch' : 'batches'}
              </span>
            </div>

            {/* Line Items Overview */}
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1 divide-y divide-gray-100">
              {items.map((item: CartItem) => {
                const shapeOption = item.options.shape 
                  ? item.options.shape.charAt(0).toUpperCase() + item.options.shape.slice(1)
                  : 'Standard';

                return (
                  <div key={item.id} className="pt-2.5 first:pt-0 flex items-start gap-3">
                    {isImageArtwork(item.artworkFileId) ? (
                      <img
                        src={`/api/v1/uploads/${item.artworkFileId}`}
                        alt="Artwork"
                        className="w-10 h-10 rounded-lg object-cover border border-gray-200 bg-white shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-5 h-5" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0 text-xs">
                      <span className="font-bold text-gray-900 block truncate">
                        {item.productName}
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                        <span>{item.quantity.toLocaleString()} units</span>
                        <span>&bull;</span>
                        <span className="text-emerald-700 font-medium">{shapeOption}</span>
                        {item.backArtworkFileId && (
                          <>
                            <span>&bull;</span>
                            <span className="text-emerald-700 font-semibold">Front + Back</span>
                          </>
                        )}
                      </div>
                      <span className="text-[10px] text-gray-400">
                        &#8377;{item.unitPrice.toFixed(2)}/card
                      </span>
                    </div>
                    <div className="text-right text-xs font-bold text-gray-900 font-mono shrink-0">
                      &#8377;{item.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Price Calculations */}
            <div className="space-y-2.5 text-xs text-gray-600 border-t border-gray-100 pt-4">
              <div className="flex justify-between">
                <span>Production Subtotal:</span>
                <span className="font-bold text-gray-900 font-mono">
                  &#8377;{(quote ? quote.subtotal : subtotal).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span>Freight &amp; Courier:</span>
                <span className="font-semibold text-gray-800 font-mono">
                  {quoting ? (
                    <span className="text-gray-400">Updating...</span>
                  ) : quote && quote.shippingFee === 0 ? (
                    <span className="text-emerald-700 uppercase text-[11px] font-bold">Free</span>
                  ) : (
                    <>&#8377;{(quote ? quote.shippingFee : shippingMethod === 'express' ? 350 : subtotal >= 3000 ? 0 : 150).toFixed(2)}</>
                  )}
                </span>
              </div>

              <div className="flex justify-between">
                <span>GST (18% applied to run &amp; shipping):</span>
                <span className="font-medium text-gray-800 font-mono">
                  {quoting ? (
                    <span className="text-gray-400">Updating...</span>
                  ) : (
                    <>&#8377;{(quote ? quote.gstAmount : Math.round((subtotal + (shippingMethod === 'express' ? 350 : subtotal >= 3000 ? 0 : 150)) * 0.18 * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</>
                  )}
                </span>
              </div>

              {quoteError && (
                <div className="text-[10px] text-rose-500 font-semibold">
                  {quoteError}
                </div>
              )}

              {/* Total Calculation */}
              <div className="border-t border-gray-200 pt-3 flex justify-between items-baseline">
                <span className="text-sm font-bold text-gray-900">Grand Total:</span>
                <div className="text-right">
                  <span className="text-xl font-extrabold text-gray-900 tracking-tight font-mono">
                    &#8377;{(quote ? quote.grandTotal : Math.round((subtotal + (shippingMethod === 'express' ? 350 : subtotal >= 3000 ? 0 : 150)) * 1.18 * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-[10px] text-gray-400 block">Includes 18% GST &amp; Dispatch</span>
                </div>
              </div>
            </div>

            {/* Action Trigger */}
            <div className="space-y-3 pt-1">
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting || quoting}
                className="w-full bg-[#173424] hover:bg-[#122b1d] text-white py-4 px-6 rounded-xl font-bold text-xs sm:text-sm transition-all shadow-md shadow-emerald-950/20 hover:-translate-y-0.5 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Continue to Simulated Payment</span>
                    <ArrowRight className="w-4 h-4 text-emerald-400" />
                  </>
                )}
              </button>

              <div className="flex items-center justify-center gap-2 text-[10px] text-gray-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Encrypted Bangalore Commercial Press Checkout</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Payment Sandbox Modal */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        order={activeOrder}
        onPaymentSuccess={handlePaymentSuccess}
      />
    </div>
  );
}
