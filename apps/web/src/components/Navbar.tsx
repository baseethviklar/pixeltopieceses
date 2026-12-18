import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Layers, ShoppingCart, LogIn, LogOut, Printer, ChevronDown, PackageCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function Navbar() {
  const location = useLocation();
  const { customer, loading, logout } = useAuth();
  const { items, openDrawer } = useCart();
  const [productsOpen, setProductsOpen] = useState(false);

  const isActive = (path: string) => {
    if (path === '/' && location.pathname === '/') return true;
    if (path !== '/' && location.pathname.startsWith(path)) return true;
    return false;
  };

  const handleLogout = async (e: React.MouseEvent) => {
    e.preventDefault();
    await logout();
  };

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand Logo & Commercial Press Badging */}
        <Link to="/" className="flex items-center gap-3 group focus:outline-none">
          <div className="w-9 h-9 rounded-lg bg-[#173424] flex items-center justify-center text-white shadow-xs group-hover:bg-[#122b1d] transition-colors">
            <Layers className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-lg text-gray-900 tracking-tight leading-none">
              Pixel<span className="text-emerald-700">To</span>Pieces
            </span>
            <span className="text-[10px] uppercase font-semibold text-gray-400 tracking-wider mt-0.5">
              Commercial Press
            </span>
          </div>
        </Link>

        {/* Primary Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 lg:gap-8">
          <Link
            to="/"
            className={`text-sm font-semibold transition-colors py-1 relative ${
              isActive('/') && location.pathname === '/'
                ? 'text-[#173424] border-b-2 border-[#173424]'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Home
          </Link>

          {/* Multi-Product Catalog Dropdown */}
          <div className="relative" onMouseLeave={() => setProductsOpen(false)}>
            <button
              onClick={() => setProductsOpen(!productsOpen)}
              onMouseEnter={() => setProductsOpen(true)}
              className={`text-sm font-semibold transition-colors py-1 relative flex items-center gap-1 focus:outline-none ${
                isActive('/visiting-cards') ||
                isActive('/stationery') ||
                isActive('/marketing') ||
                isActive('/envelopes') ||
                isActive('/packaging-labels') ||
                isActive('/events-invitations') ||
                isActive('/sample-kits')
                  ? 'text-[#173424] border-b-2 border-[#173424]'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <span>Catalog</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {productsOpen && (
              <div
                className="absolute top-full left-0 mt-1 w-[460px] bg-white border border-gray-200 rounded-xl shadow-xl pt-3 pb-2 z-50 text-left overflow-hidden"
                onMouseEnter={() => setProductsOpen(true)}
                onMouseLeave={() => setProductsOpen(false)}
              >
                <div className="grid grid-cols-2 gap-2 px-3 pb-3">
                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                      Business &amp; Marketing
                    </div>
                    <Link
                      to="/visiting-cards/visiting-cards"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Visiting Cards (85×55mm)
                    </Link>
                    <Link
                      to="/stationery/letterheads"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Corporate Letterheads (A4)
                    </Link>
                    <Link
                      to="/marketing/flyers"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Marketing Flyers (A5)
                    </Link>
                    <Link
                      to="/marketing/brochures-a4-trifold"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Tri-Fold Brochures (A4)
                    </Link>
                    <Link
                      to="/envelopes/dl"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Executive Envelopes (DL)
                    </Link>
                    <Link
                      to="/stationery-letterheads/custom-bill-books"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Custom Bill Books
                    </Link>
                  </div>

                  <div>
                    <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                      Packaging &amp; Events
                    </div>
                    <Link
                      to="/packaging-labels/custom-stickers-labels"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Custom Stickers &amp; Labels
                    </Link>
                    <Link
                      to="/packaging-labels/thank-you-insert-cards"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Thank You / Insert Cards
                    </Link>
                    <Link
                      to="/events-invitations/wedding-event-invites"
                      onClick={() => setProductsOpen(false)}
                      className="block px-2 py-1.5 rounded-lg text-xs font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-900 transition-colors"
                    >
                      Wedding &amp; Event Invites
                    </Link>
                  </div>
                </div>

                <div className="border-t border-gray-100 bg-emerald-50/50 px-4 py-2.5">
                  <Link
                    to="/sample-kits/paper-finish-sample-kit"
                    onClick={() => setProductsOpen(false)}
                    className="flex items-center justify-between text-xs font-bold text-emerald-900 hover:text-emerald-700 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <PackageCheck className="w-4 h-4 text-emerald-700" />
                      <span>Order Paper &amp; Finish Sample Kit — ₹199</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          <Link
            to="/about"
            className={`text-sm font-semibold transition-colors py-1 relative ${
              isActive('/about')
                ? 'text-[#173424] border-b-2 border-[#173424]'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            About
          </Link>
          <Link
            to="/contact"
            className={`text-sm font-semibold transition-colors py-1 relative ${
              isActive('/contact')
                ? 'text-[#173424] border-b-2 border-[#173424]'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Contact
          </Link>

          {customer?.role === 'ADMIN' && (
            <Link
              to="/admin/production"
              className={`text-sm font-bold transition-colors py-1 relative flex items-center gap-1.5 ${
                isActive('/admin')
                  ? 'text-purple-800 border-b-2 border-purple-800'
                  : 'text-purple-700 hover:text-purple-900'
              }`}
            >
              <Printer className="w-4 h-4 text-purple-600" />
              <span>Pressroom Queue</span>
            </Link>
          )}
        </nav>

        {/* Auth & Cart Actions */}
        <div className="flex items-center gap-3 sm:gap-4">
          {loading ? (
            <div className="w-7 h-7 rounded-full bg-gray-200 animate-pulse" />
          ) : customer ? (
            <div className="flex items-center gap-2.5">
              <Link
                to="/account"
                className="flex items-center gap-2 py-1 px-2.5 rounded-lg border border-gray-200 hover:border-emerald-600 bg-gray-50 transition-colors group"
                title="Account Dashboard"
              >
                <div className="w-6 h-6 rounded-full bg-emerald-700 text-white flex items-center justify-center text-xs font-bold uppercase">
                  {customer.name ? customer.name.charAt(0) : customer.email.charAt(0)}
                </div>
                <span className="text-xs font-semibold text-gray-700 group-hover:text-emerald-900 max-w-[120px] truncate hidden sm:inline">
                  {customer.name || customer.email.split('@')[0]}
                </span>
                {customer.role === 'ADMIN' && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-purple-100 text-purple-800 tracking-wider uppercase border border-purple-200">
                    Admin
                  </span>
                )}
              </Link>
              <button
                onClick={handleLogout}
                className="p-2 text-gray-400 hover:text-rose-600 transition-colors rounded-lg hover:bg-rose-50"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="text-xs font-semibold text-gray-700 hover:text-gray-900 py-1.5 px-3 rounded-lg border border-gray-200 hover:border-gray-300 transition-colors flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </Link>
              <Link
                to="/signup"
                className="text-xs font-semibold text-white bg-[#173424] hover:bg-[#122b1d] py-1.5 px-3 rounded-lg shadow-xs transition-colors hidden sm:inline"
              >
                Register
              </Link>
            </div>
          )}

          {/* Cart Drawer Trigger */}
          <button
            onClick={openDrawer}
            className="p-2 text-gray-600 hover:text-gray-900 relative rounded-lg hover:bg-gray-100 transition-colors focus:outline-none"
            aria-label="View Cart"
          >
            <ShoppingCart className="w-5 h-5 text-gray-700" />
            {items.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center animate-in fade-in zoom-in">
                {items.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
