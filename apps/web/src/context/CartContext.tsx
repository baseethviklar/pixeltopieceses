import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  getProductQuantityRule,
  validateProductQuantity,
} from '../utils/quantityRules';

export interface CartItem {
  id: string;
  productId: string;
  sku?: string | null;
  productSlug: string;
  productName: string;
  category: string;
  quantity: number;
  minQuantity?: number;
  quantityStep?: number;
  options: Record<string, string>;
  unitPrice: number;
  total: number;
  priceBreakdown: Record<string, number>;
  artworkFileId: string;
  backArtworkFileId?: string | null;
  addedAt: string;
  updatedAt: string;
}

export interface AddToCartPayload {
  productId: string;
  quantity: number;
  options?: Record<string, string>;
  artworkFileId: string;
  backArtworkFileId?: string | null;
}

interface CartContextType {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  loading: boolean;
  actionLoading: boolean;
  isDrawerOpen: boolean;
  error: string | null;
  addToCart: (payload: AddToCartPayload) => Promise<void>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  openDrawer: () => void;
  closeDrawer: () => void;
  refreshCart: () => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [itemCount, setItemCount] = useState<number>(0);
  const [subtotal, setSubtotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const applyCartData = (data: { items: CartItem[]; itemCount: number; subtotal: number }) => {
    setItems(data.items || []);
    setItemCount(data.itemCount || 0);
    setSubtotal(data.subtotal || 0);
  };

  const refreshCart = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/v1/cart', {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Failed to load cart');
      }
      const data = await res.json();
      applyCartData(data);
    } catch (err: any) {
      console.error('[CartContext] Failed to fetch cart:', err);
      setError(err.message || 'Error loading cart');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addToCart = async (payload: AddToCartPayload) => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/cart/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to add item to cart');
      }

      applyCartData(data);
      setIsDrawerOpen(true);
    } catch (err: any) {
      console.error('[CartContext] addToCart error:', err);
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  const updateQuantity = async (itemId: string, quantity: number) => {
    const existingItem = items.find((it) => it.id === itemId);
    const rule = existingItem
      ? getProductQuantityRule(existingItem)
      : getProductQuantityRule({ minQuantity: 500, quantityStep: 500 });
    const validation = validateProductQuantity(quantity, rule);
    if (!validation.valid) {
      setError(validation.error);
      throw new Error(validation.error);
    }

    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/cart/items/${itemId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ quantity }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update item quantity');
      }

      applyCartData(data);
    } catch (err: any) {
      console.error('[CartContext] updateQuantity error:', err);
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  const removeItem = async (itemId: string) => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/cart/items/${itemId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to remove item from cart');
      }

      applyCartData(data);
    } catch (err: any) {
      console.error('[CartContext] removeItem error:', err);
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  const clearCart = async () => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/cart', {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to clear cart');
      }

      applyCartData(data);
    } catch (err: any) {
      console.error('[CartContext] clearCart error:', err);
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  const openDrawer = () => setIsDrawerOpen(true);
  const closeDrawer = () => setIsDrawerOpen(false);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        loading,
        actionLoading,
        isDrawerOpen,
        error,
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        openDrawer,
        closeDrawer,
        refreshCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
