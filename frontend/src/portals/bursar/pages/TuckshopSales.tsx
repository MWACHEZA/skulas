import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import api from '../../../lib/api';
import { toast } from '../../../context/ToastContext';

interface TuckshopItem {
  id: string;
  name: string;
  price: number;
  stock: number;
  category?: string;
  barcode?: string;
}

interface CartItem extends TuckshopItem {
  quantity: number;
}

interface Sale {
  id: string;
  totalAmount: number;
  soldAt: string;
  studentId?: string;
  paymentMethod?: string;
}

export default function TuckshopSales() {
  const [items, setItems] = useState<TuckshopItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingItems, setLoadingItems] = useState(true);

  // Checkout state (Bank Card / POS Swipe or Cash)
  const [paymentMethod, setPaymentMethod] = useState<'SWIPE' | 'CASH' | 'ECOCASH'>('SWIPE');
  const [studentId, setStudentId] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    fetchItems();
    fetchRecentSales();
  }, []);

  const fetchItems = async () => {
    try {
      setLoadingItems(true);
      const res = await api.get('/api/tuckshop/items');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      console.error('Failed to fetch items', e);
    } finally {
      setLoadingItems(false);
    }
  };

  const fetchRecentSales = async () => {
    try {
      const res = await api.get('/api/tuckshop/sales/recent');
      setRecentSales(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      console.error('Failed to fetch recent sales', e);
    }
  };

  const addToCart = (item: TuckshopItem) => {
    if (item.stock <= 0) {
      toast.warning(`${item.name} is out of stock!`);
      return;
    }
    const existing = cart.find(c => c.id === item.id);
    if (existing) {
      if (existing.quantity >= item.stock) {
        toast.warning(`Only ${item.stock} units of ${item.name} available!`);
        return;
      }
      setCart(cart.map(c => c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart([...cart, { ...item, quantity: 1 }]);
    }
  };

  const updateQuantity = (id: string, delta: number) => {
    const item = cart.find(c => c.id === id);
    if (!item) return;
    const nextQty = item.quantity + delta;
    if (nextQty <= 0) {
      setCart(cart.filter(c => c.id !== id));
      return;
    }
    if (nextQty > item.stock) {
      toast.warning(`Only ${item.stock} units in stock!`);
      return;
    }
    setCart(cart.map(c => c.id === id ? { ...c, quantity: nextQty } : c));
  };

  const removeFromCart = (id: string) => {
    setCart(cart.filter(c => c.id !== id));
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      toast.warning('Cart is empty');
      return;
    }

    setIsProcessing(true);
    try {
      await api.post('/api/tuckshop/sales', {
        items: cart.map(c => ({ itemId: c.id, quantity: c.quantity, price: c.price })),
        paymentMethod,
        studentId: studentId.trim() || null
      });
      toast.success('Sale processed & recorded successfully!');
      setCart([]);
      setStudentId('');
      fetchItems();
      fetchRecentSales();
    } catch (e: unknown) {
      console.error('Checkout error:', e);
      const errMsg = axios.isAxiosError(e) ? e.response?.data?.error : undefined;
      toast.error(errMsg || 'Failed to process sale');
    } finally {
      setIsProcessing(false);
    }
  };

  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + (item.price * item.quantity), 0), [cart]);
  const totalItemsInCart = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return items.slice(0, 12);
    return items.filter(i =>
      i.name.toLowerCase().includes(q) ||
      (i.barcode && i.barcode.toLowerCase().includes(q)) ||
      (i.category && i.category.toLowerCase().includes(q))
    );
  }, [items, searchQuery]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* POS Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: 14,
        padding: '22px 26px',
        color: '#fff',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.2)'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{
              background: 'rgba(16, 185, 129, 0.2)',
              color: '#34d399',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              padding: '2px 10px',
              borderRadius: 20,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981' }} />
              POS Terminal Active
            </span>
            <span style={{ fontSize: '0.76rem', color: '#94a3b8', fontWeight: 600 }}>
              {items.length} Products Available
            </span>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800, color: '#f8fafc', letterSpacing: '-0.01em' }}>
            Tuckshop Point of Sale (Card, Cash & EcoCash)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#94a3b8' }}>
            Scan barcodes or tap items below to build a receipt, then settle via POS Swipe, Cash, or EcoCash.
          </p>
        </div>

        <div style={{
          background: 'rgba(255,255,255,0.08)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 12,
          padding: '10px 18px',
          textAlign: 'right'
        }}>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase' }}>
            Active Cart Total
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#34d399', fontFamily: 'monospace' }}>
            ${subtotal.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Main 2-Column POS Workspace */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: 20,
        alignItems: 'start'
      }}>
        {/* LEFT: Product Catalog + Cart Table */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Quick-Pick Catalog Card */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            padding: 20,
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-barcode" style={{ color: '#2563eb' }} />
                Product Lookup & Quick-Add
              </h3>
              <span style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
                Tap any item to add to cart
              </span>
            </div>

            <div style={{ position: 'relative', marginBottom: 14 }}>
              <i className="fas fa-search" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '0.9rem' }} />
              <input
                type="text"
                className="portal-input"
                style={{ width: '100%', padding: '10px 14px 10px 38px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.9rem', boxSizing: 'border-box' }}
                placeholder="Search by item name, category, or scan barcode..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            {loadingItems ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
                <i className="fas fa-spinner fa-spin mr-2" /> Loading tuckshop catalog...
              </div>
            ) : filteredItems.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', background: '#f8fafc', borderRadius: 10, border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '0.88rem' }}>
                {items.length === 0
                  ? 'No tuckshop items in inventory yet. Add stock in the Tuckshop Stock Inventory tab.'
                  : 'No items match your search.'}
              </div>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))',
                gap: 10,
                maxHeight: 260,
                overflowY: 'auto',
                paddingRight: 2
              }}>
                {filteredItems.map(item => {
                  const outOfStock = item.stock <= 0;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => addToCart(item)}
                      disabled={outOfStock}
                      style={{
                        textAlign: 'left',
                        padding: '12px',
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        background: outOfStock ? '#f8fafc' : '#fff',
                        opacity: outOfStock ? 0.6 : 1,
                        cursor: outOfStock ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 8,
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={e => { if (!outOfStock) { e.currentTarget.style.borderColor = '#2563eb'; e.currentTarget.style.background = '#eff6ff'; } }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = outOfStock ? '#f8fafc' : '#fff'; }}
                    >
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.86rem', lineHeight: 1.3 }}>
                        {item.name}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span style={{ fontWeight: 800, color: '#059669', fontSize: '0.92rem' }}>
                          ${item.price.toFixed(2)}
                        </span>
                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: outOfStock ? '#fee2e2' : item.stock < 10 ? '#fef3c7' : '#f1f5f9',
                          color: outOfStock ? '#b91c1c' : item.stock < 10 ? '#b45309' : '#475569'
                        }}>
                          {outOfStock ? 'Out' : `${item.stock} left`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Current Cart Items Card */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid #f1f5f9',
              background: '#fafafa',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-shopping-cart" style={{ color: '#0284c7' }} />
                Current Transaction Basket
                <span style={{
                  background: '#e0f2fe',
                  color: '#0369a1',
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontSize: '0.74rem',
                  fontWeight: 800
                }}>
                  {totalItemsInCart} {totalItemsInCart === 1 ? 'item' : 'items'}
                </span>
              </h3>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#dc2626',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Clear Cart
                </button>
              )}
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '11px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Item</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>Qty</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Price</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.74rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Total</th>
                    <th style={{ padding: '11px 12px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {cart.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '42px 20px', textAlign: 'center' }}>
                        <div style={{
                          width: 48,
                          height: 48,
                          borderRadius: '50%',
                          background: '#f1f5f9',
                          color: '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.25rem',
                          margin: '0 auto 10px'
                        }}>
                          <i className="fas fa-shopping-basket" />
                        </div>
                        <div style={{ fontWeight: 700, color: '#475569', fontSize: '0.92rem' }}>Cart is empty</div>
                        <div style={{ color: '#94a3b8', fontSize: '0.8rem', marginTop: 2 }}>Select products from the lookup grid above to begin a sale.</div>
                      </td>
                    </tr>
                  ) : (
                    cart.map(item => (
                      <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: '#0f172a', fontSize: '0.88rem' }}>
                          {item.name}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f1f5f9', borderRadius: 8, padding: '2px 6px' }}>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, -1)}
                              style={{ width: 22, height: 22, borderRadius: 6, border: 'none', background: '#fff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}
                            >
                              -
                            </button>
                            <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 800, fontSize: '0.85rem' }}>{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.id, 1)}
                              style={{ width: 22, height: 22, borderRadius: 6, border: 'none', background: '#fff', color: '#334155', fontWeight: 800, cursor: 'pointer' }}
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', color: '#64748b', fontSize: '0.86rem' }}>
                          ${item.price.toFixed(2)}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 800, color: '#059669', fontSize: '0.9rem' }}>
                          ${(item.price * item.quantity).toFixed(2)}
                        </td>
                        <td style={{ padding: '12px 12px', textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            style={{ color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, width: 28, height: 28, cursor: 'pointer' }}
                            title="Remove item"
                          >
                            <i className="fas fa-times" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT: Checkout Panel + Recent Transactions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Checkout Panel */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            padding: 22,
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '18px 20px',
              marginBottom: 20,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Total Amount Due
                </div>
                <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>
                  {totalItemsInCart} {totalItemsInCart === 1 ? 'unit' : 'units'} in basket
                </div>
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', fontFamily: 'monospace' }}>
                ${subtotal.toFixed(2)}
              </div>
            </div>

            {/* Payment Method Visual Selector */}
            <div style={{ marginBottom: 18 }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                Select Payment Method
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {[
                  { id: 'SWIPE' as const, label: 'Bank Card', sub: 'Swipe / Tap', icon: 'fas fa-credit-card' },
                  { id: 'CASH' as const, label: 'Cash', sub: 'USD / ZiG', icon: 'fas fa-money-bill-wave' },
                  { id: 'ECOCASH' as const, label: 'EcoCash', sub: 'Mobile Money', icon: 'fas fa-mobile-alt' }
                ].map(m => {
                  const active = paymentMethod === m.id;
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => setPaymentMethod(m.id)}
                      style={{
                        padding: '10px 8px',
                        borderRadius: 10,
                        border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                        background: active ? '#eff6ff' : '#fff',
                        color: active ? '#1d4ed8' : '#475569',
                        cursor: 'pointer',
                        textAlign: 'center',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <i className={m.icon} style={{ fontSize: '1.1rem', marginBottom: 4, display: 'block' }} />
                      <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>{m.label}</div>
                      <div style={{ fontSize: '0.68rem', opacity: 0.8 }}>{m.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Student ID Input */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                Student ID (Optional — For Receipt Record)
              </label>
              <div style={{ position: 'relative' }}>
                <i className="fas fa-user-graduate" style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  className="portal-input"
                  style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '0.88rem', boxSizing: 'border-box' }}
                  placeholder="e.g. STU-2600001 (leave blank for walk-in)"
                  value={studentId}
                  onChange={e => setStudentId(e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0 || isProcessing}
              style={{
                width: '100%',
                padding: '14px 20px',
                borderRadius: 10,
                border: 'none',
                background: cart.length === 0 || isProcessing
                  ? '#cbd5e1'
                  : 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                color: '#fff',
                fontSize: '1rem',
                fontWeight: 800,
                cursor: cart.length === 0 || isProcessing ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                boxShadow: cart.length > 0 && !isProcessing ? '0 4px 12px rgba(5, 150, 105, 0.3)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              {isProcessing ? (
                <><i className="fas fa-spinner fa-spin" /> Processing Sale...</>
              ) : (
                <><i className="fas fa-check-circle" /> Complete {paymentMethod === 'SWIPE' ? 'Bank Card' : paymentMethod === 'ECOCASH' ? 'EcoCash' : 'Cash'} Sale (${subtotal.toFixed(2)})</>
              )}
            </button>
          </div>

          {/* Recent Transactions Card */}
          <div style={{
            background: '#fff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
          }}>
            <div style={{
              padding: '14px 20px',
              borderBottom: '1px solid #f1f5f9',
              background: '#fafafa',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 8 }}>
                <i className="fas fa-history" style={{ color: '#64748b' }} />
                Recent Transactions
              </h3>
              <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700 }}>
                Latest {recentSales.length}
              </span>
            </div>

            <div style={{ maxHeight: 280, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '10px 16px', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Time</th>
                    <th style={{ padding: '10px 16px', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>Customer / Mode</th>
                    <th style={{ padding: '10px 16px', fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ padding: '32px 16px', textAlign: 'center', color: '#94a3b8', fontSize: '0.86rem' }}>
                        No recent sales recorded yet today.
                      </td>
                    </tr>
                  ) : (
                    recentSales.map(sale => (
                      <tr key={sale.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '10px 16px', fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                          {new Date(sale.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td style={{ padding: '10px 16px', fontSize: '0.84rem', fontWeight: 700, color: '#1e293b' }}>
                          {sale.studentId || 'Walk-in Customer'}
                          {sale.paymentMethod && (
                            <span style={{ marginLeft: 6, fontSize: '0.7rem', padding: '1px 6px', borderRadius: 4, background: '#f1f5f9', color: '#475569' }}>
                              {sale.paymentMethod}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 800, color: '#059669', fontSize: '0.88rem' }}>
                          ${sale.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
