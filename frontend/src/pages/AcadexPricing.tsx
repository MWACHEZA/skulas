import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import MarketingNav from '../components/layout/MarketingNav';
import MarketingFooter from '../components/layout/MarketingFooter';
import api from '../lib/api';
import '../styles/landing.css';

interface PublicPlan {
  id: string;
  name: string;
  priceMonthly: number;
  currency: string;
  maxStudents: number;
  maxTeachers: number;
  maxStorageMb: number;
  modulesJson?: Record<string, boolean> | null;
  features?: string[];
}

const FALLBACK_PLANS: PublicPlan[] = [
  {
    id: 'basic',
    name: 'Basic',
    priceMonthly: 49,
    currency: 'USD',
    maxStudents: 300,
    maxTeachers: 25,
    maxStorageMb: 2048,
    modulesJson: { fees: true, exams: true }
  },
  {
    id: 'pro',
    name: 'Pro',
    priceMonthly: 99,
    currency: 'USD',
    maxStudents: 1000,
    maxTeachers: 80,
    maxStorageMb: 10240,
    modulesJson: { fees: true, exams: true, transport: true, boarding: true, clinic: true }
  },
  {
    id: 'premium',
    name: 'Premium',
    priceMonthly: 199,
    currency: 'USD',
    maxStudents: 5000,
    maxTeachers: 300,
    maxStorageMb: 51200,
    modulesJson: { fees: true, exams: true, transport: true, boarding: true, clinic: true, tuckshop: true, uniforms: true, farm: true }
  }
];

const MODULE_LABELS: Record<string, string> = {
  fees: 'Fees & Invoicing',
  exams: 'Exams & Report Cards',
  transport: 'Transport & Fleet',
  boarding: 'Boarding & Hostels',
  dining: 'Dining Hall Service',
  clinic: 'Clinic & Health',
  tuckshop: 'Tuckshop & POS',
  uniforms: 'Uniforms Store',
  farm: 'School Farm'
};

export default function AcadexPricing() {
  const [plans, setPlans] = useState<PublicPlan[]>(FALLBACK_PLANS);
  const [billingPeriod, setBillingPeriod] = useState<'Monthly' | 'Termly' | 'Yearly'>('Monthly');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/saas-billing/public/plans')
      .then(res => {
        if (Array.isArray(res.data?.plans) && res.data.plans.length > 0) {
          setPlans(res.data.plans);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const getDisplayPrice = (monthly: number) => {
    if (billingPeriod === 'Yearly') return { amount: monthly * 10, suffix: '/ year (2 months free)' };
    if (billingPeriod === 'Termly') return { amount: monthly * 3, suffix: '/ term (3 months)' };
    return { amount: monthly, suffix: '/ month' };
  };

  return (
    <div style={{ minHeight: '100vh', background: '#0b1120', color: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
      <MarketingNav />

      <main style={{ flex: 1, maxWidth: 1180, width: '100%', margin: '0 auto', padding: '110px 20px 80px' }}>
        <div style={{ textAlign: 'center', maxWidth: 740, margin: '0 auto 40px' }}>
          <span style={{ display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.35)', color: '#34d399', fontSize: '0.76rem', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 16 }}>
            14-Day Free Trial • Verified Zimbabwe Schools
          </span>
          <h1 style={{ margin: '0 0 14px', fontSize: 'clamp(2rem, 4.5vw, 3.1rem)', fontWeight: 900, lineHeight: 1.12 }}>
            Simple, Predictable Plans for <span style={{ color: '#34d399' }}>Every School.</span>
          </h1>
          <p style={{ margin: '0 0 28px', color: '#94a3b8', fontSize: '1.02rem', lineHeight: 1.6 }}>
            Choose the plan that fits your campus — Day School, Boarding School, or Day &amp; Boarding. Pay easily via EcoCash, Bank Transfer, or Cash at office.
          </p>

          {/* Billing Period Toggle */}
          <div style={{ display: 'inline-flex', gap: 6, background: '#111c33', padding: 6, borderRadius: 14, border: '1px solid rgba(255,255,255,0.1)' }}>
            {(['Monthly', 'Termly', 'Yearly'] as const).map(p => {
              const active = billingPeriod === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setBillingPeriod(p)}
                  style={{
                    padding: '9px 18px',
                    borderRadius: 10,
                    border: 'none',
                    background: active ? '#2563eb' : 'transparent',
                    color: active ? '#fff' : '#cbd5e1',
                    fontWeight: 800,
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  {p}{' '}
                  {p === 'Yearly' && (
                    <span style={{ marginLeft: 6, padding: '2px 7px', borderRadius: 999, background: '#10b981', color: '#052e16', fontSize: '0.7rem', fontWeight: 900 }}>
                      2 MONTHS FREE
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Plans Grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>Loading live subscription plans...</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 22, alignItems: 'stretch' }}>
            {plans.map((plan, idx) => {
              const isFeatured = plan.name.toLowerCase() === 'pro' || (plans.length >= 3 && idx === 1);
              const price = getDisplayPrice(plan.priceMonthly);
              const enabledMods = Object.entries(plan.modulesJson || {})
                .filter(([, enabled]) => Boolean(enabled))
                .map(([key]) => MODULE_LABELS[key] || key);

              return (
                <div
                  key={plan.id}
                  style={{
                    background: isFeatured ? 'linear-gradient(180deg, #172554 0%, #0f172a 100%)' : '#0f172a',
                    border: isFeatured ? '2px solid #3b82f6' : '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 20,
                    padding: 28,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    position: 'relative',
                    boxShadow: isFeatured ? '0 20px 50px rgba(37,99,235,0.22)' : 'none'
                  }}
                >
                  {isFeatured && (
                    <span style={{ position: 'absolute', top: -12, right: 20, background: '#2563eb', color: '#fff', padding: '4px 12px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      Most Popular
                    </span>
                  )}

                  <div>
                    <h2 style={{ margin: '0 0 8px', fontSize: '1.3rem', fontWeight: 800, color: '#fff' }}>{plan.name}</h2>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, margin: '12px 0 18px' }}>
                      <span style={{ fontSize: '2.5rem', fontWeight: 900, color: isFeatured ? '#38bdf8' : '#34d399' }}>
                        ${price.amount}
                      </span>
                      <span style={{ fontSize: '0.86rem', color: '#94a3b8' }}>{price.suffix}</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, background: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 12, marginBottom: 20, fontSize: '0.8rem' }}>
                      <div>
                        <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>Students</div>
                        <strong style={{ color: '#fff' }}>Up to {plan.maxStudents}</strong>
                      </div>
                      <div>
                        <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>Teachers</div>
                        <strong style={{ color: '#fff' }}>Up to {plan.maxTeachers}</strong>
                      </div>
                      <div>
                        <div style={{ color: '#94a3b8', fontSize: '0.72rem' }}>Storage</div>
                        <strong style={{ color: '#fff' }}>{Math.round(plan.maxStorageMb / 1024)} GB</strong>
                      </div>
                    </div>

                    <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#94a3b8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10 }}>
                      Included Modules
                    </div>
                    <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.88rem', color: '#e2e8f0' }}>
                      <li><i className="fas fa-check-circle" style={{ color: '#34d399', marginRight: 8 }}></i>Dedicated Portal &amp; Subdomain</li>
                      <li><i className="fas fa-check-circle" style={{ color: '#34d399', marginRight: 8 }}></i>Admin, Teacher, Bursar, Parent &amp; Student Portals</li>
                      {enabledMods.map(m => (
                        <li key={m}><i className="fas fa-check-circle" style={{ color: '#34d399', marginRight: 8 }}></i>{m}</li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to="/request-trial"
                    style={{
                      display: 'block',
                      textAlign: 'center',
                      padding: '13px 18px',
                      borderRadius: 12,
                      background: isFeatured ? '#2563eb' : 'rgba(255,255,255,0.08)',
                      color: '#fff',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '0.92rem',
                      border: isFeatured ? 'none' : '1px solid rgba(255,255,255,0.16)'
                    }}
                  >
                    Request 14-Day Free Trial &rarr;
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Payment Methods Info */}
        <div style={{ marginTop: 40, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1rem', color: '#fff' }}>Zimbabwe-Friendly Billing</div>
            <div style={{ fontSize: '0.86rem', color: '#94a3b8', marginTop: 4 }}>
              Pay via <strong>EcoCash</strong>, <strong>Bank Transfer</strong>, or <strong>Cash at Office</strong>. Start with a 14-day Pro Trial (up to 50 students) with zero upfront cost.
            </div>
          </div>
          <Link to="/request-trial" style={{ padding: '10px 20px', borderRadius: 10, background: '#10b981', color: '#052e16', fontWeight: 800, textDecoration: 'none', fontSize: '0.88rem' }}>
            Request Free Trial
          </Link>
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
}
