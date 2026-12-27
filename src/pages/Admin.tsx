import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  BadgeCheck,
  CalendarDays,
  Check,
  Clock3,
  KeyRound,
  LogOut,
  Phone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { useApp } from '../store'
import {
  categoryBySlug,
  formatDate,
  formatIndianMobile,
  formatINR,
  societyBySlug,
} from '../lib'
import type { Booking, Listing } from '../types'

const ADMIN_SESSION_KEY = 'renthood:admin-token'
type AdminTab = 'pending' | 'approved' | 'rejected' | 'bookings'

export function Admin() {
  const { notify } = useApp()
  const [token, setToken] = useState(() => sessionStorage.getItem(ADMIN_SESSION_KEY) || '')
  const [tokenInput, setTokenInput] = useState('')
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [tab, setTab] = useState<AdminTab>('pending')
  const [listings, setListings] = useState<Listing[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])

  const loadAdminData = useCallback(async (adminToken: string) => {
    setLoading(true)
    setAuthError('')
    try {
      const response = await fetch('/api/admin/listings', {
        headers: { 'x-admin-token': adminToken },
      })
      const data = (await response.json().catch(() => ({}))) as {
        listings?: Listing[]
        bookings?: Booking[]
        error?: string
      }
      if (!response.ok) {
        if (response.status === 401) {
          sessionStorage.removeItem(ADMIN_SESSION_KEY)
          setToken('')
          setAuthError(data.error || 'Invalid admin token.')
          return
        }
        throw new Error(data.error || 'Could not load admin data.')
      }
      setListings(Array.isArray(data.listings) ? data.listings : [])
      setBookings(Array.isArray(data.bookings) ? data.bookings : [])
      sessionStorage.setItem(ADMIN_SESSION_KEY, adminToken)
      setToken(adminToken)
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Network error loading admin data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (token) {
      loadAdminData(token)
    }
  }, [token, loadAdminData])

  function handleSignIn(event: FormEvent) {
    event.preventDefault()
    const trimmed = tokenInput.trim()
    if (!trimmed) return
    loadAdminData(trimmed)
  }

  function signOut() {
    sessionStorage.removeItem(ADMIN_SESSION_KEY)
    setToken('')
    setTokenInput('')
    setListings([])
    setBookings([])
  }

  async function moderate(id: string, action: 'approve' | 'reject' | 'delete') {
    if (!token || busyId) return
    setBusyId(id)
    try {
      const url =
        action === 'delete'
          ? `/api/admin/listings/${encodeURIComponent(id)}`
          : `/api/admin/listings/${encodeURIComponent(id)}/${action}`
      const response = await fetch(url, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        headers: { 'x-admin-token': token },
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        notify(data.error || 'Action failed.', 'info')
        return
      }
      if (action === 'approve') notify('Listing approved and now live for residents!')
      else if (action === 'reject') notify('Listing rejected and hidden from public view.', 'info')
      else notify('Listing permanently deleted.', 'info')
      await loadAdminData(token)
    } finally {
      setBusyId(null)
    }
  }

  if (!token) {
    return (
      <main id="main" className="page-shell dashboard-page">
        <div className="container">
          <div className="account-signin-wrap">
            <div className="account-signin-card">
              <span className="eyebrow">RentHood Admin</span>
              <h1>Admin Verification Portal</h1>
              <p>
                Enter your <code>ADMIN_TOKEN</code> to review pending resident listings,
                approve or reject items, and view bookings.
              </p>
              <form onSubmit={handleSignIn} className="checkout-form">
                <label className="field field-full">
                  <span>Admin Token</span>
                  <input
                    type="password"
                    value={tokenInput}
                    onChange={(event) => setTokenInput(event.target.value)}
                    placeholder="Paste your ADMIN_TOKEN"
                    required
                  />
                </label>
                {authError && <p className="form-error" role="alert">{authError}</p>}
                <button
                  type="submit"
                  className="button button-primary button-lg"
                  disabled={!tokenInput.trim() || loading}
                >
                  <KeyRound size={17} /> {loading ? 'Verifying…' : 'Sign in as Admin'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    )
  }

  const pending = listings.filter((item) => item.approvalStatus === 'pending' || !item.approvalStatus)
  const approved = listings.filter((item) => item.approvalStatus === 'approved')
  const rejected = listings.filter((item) => item.approvalStatus === 'rejected')

  const activeList = tab === 'pending' ? pending : tab === 'approved' ? approved : rejected

  return (
    <main id="main" className="page-shell dashboard-page">
      <div className="container">
        <div className="dashboard-head">
          <div>
            <span className="eyebrow">RentHood Admin</span>
            <h1>Listing Verification & Bookings</h1>
            <p>Approve resident listings to make them live across their 1 km society cluster.</p>
          </div>
          <div className="dashboard-head-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={() => loadAdminData(token)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <button type="button" className="button button-ghost" onClick={signOut}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>

        <div className="stat-grid">
          <article className="stat-card">
            <span className="stat-icon stat-icon-yellow"><Clock3 size={18} /></span>
            <span className="stat-label">Pending review</span>
            <strong>{pending.length}</strong>
            <span className="stat-trend">Needs validation</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon stat-icon-mint"><BadgeCheck size={18} /></span>
            <span className="stat-label">Approved & live</span>
            <strong>{approved.length}</strong>
            <span className="stat-trend">Visible publicly</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon stat-icon-coral"><X size={18} /></span>
            <span className="stat-label">Rejected</span>
            <strong>{rejected.length}</strong>
            <span className="stat-trend">Hidden from public</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon"><CalendarDays size={18} /></span>
            <span className="stat-label">Total bookings</span>
            <strong>{bookings.length}</strong>
            <span className="stat-trend">Across all societies</span>
          </article>
        </div>

        <div className="dashboard-tabs" role="tablist">
          <button type="button" className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}>
            <Clock3 size={15} /> Pending <span>{pending.length}</span>
          </button>
          <button type="button" className={tab === 'approved' ? 'active' : ''} onClick={() => setTab('approved')}>
            <BadgeCheck size={15} /> Approved <span>{approved.length}</span>
          </button>
          <button type="button" className={tab === 'rejected' ? 'active' : ''} onClick={() => setTab('rejected')}>
            <X size={15} /> Rejected <span>{rejected.length}</span>
          </button>
          <button type="button" className={tab === 'bookings' ? 'active' : ''} onClick={() => setTab('bookings')}>
            <CalendarDays size={15} /> Bookings <span>{bookings.length}</span>
          </button>
        </div>

        {tab !== 'bookings' ? (
          <div className="dashboard-content">
            {activeList.length > 0 ? (
              <section className="panel">
                <div className="activity-list activity-list-large">
                  {activeList.map((item) => {
                    const societyName = societyBySlug[item.societyId]?.name ?? item.societyId
                    const isDonation = item.listingType === 'donate' || item.pricePerDay === 0
                    const isBusy = busyId === item.id
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.image} alt={item.title} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.title}</strong>
                            <span
                              className={`status-pill ${
                                item.approvalStatus === 'approved'
                                  ? 'status-confirmed'
                                  : item.approvalStatus === 'rejected'
                                    ? 'status-returned'
                                    : 'status-tomorrow'
                              }`}
                            >
                              {item.approvalStatus || 'pending'}
                            </span>
                          </div>
                          <p>
                            {categoryBySlug[item.category]?.name ?? item.category} · {item.condition} ·{' '}
                            {isDonation
                              ? 'Free Donation (₹0)'
                              : `${formatINR(item.pricePerDay)}/day + ${formatINR(item.deposit)} dep`}
                          </p>
                          <p>
                            {societyName} · {item.location}
                            {item.owner.flat ? `, Flat ${item.owner.flat}` : ''} · Lender: {item.owner.name}{' '}
                            {item.owner.phone ? `(${formatIndianMobile(item.owner.phone)})` : ''}
                          </p>
                          <p style={{ color: 'var(--muted)' }}>{item.description}</p>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                            {item.approvalStatus !== 'approved' && (
                              <button
                                type="button"
                                className="button button-primary button-small"
                                disabled={isBusy}
                                onClick={() => moderate(item.id, 'approve')}
                              >
                                <Check size={14} /> Approve & Publish
                              </button>
                            )}
                            {item.approvalStatus !== 'rejected' && (
                              <button
                                type="button"
                                className="button button-outline button-small"
                                disabled={isBusy}
                                onClick={() => moderate(item.id, 'reject')}
                              >
                                <X size={14} /> {item.approvalStatus === 'approved' ? 'Unpublish' : 'Reject'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="button button-ghost button-small"
                              disabled={isBusy}
                              onClick={() => moderate(item.id, 'delete')}
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                            {item.approvalStatus === 'approved' && (
                              <Link to={`/item/${item.id}`} className="text-link">
                                View live
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : (
              <div className="dashboard-empty">
                <span><ShieldCheck size={28} /></span>
                <h3>No {tab} listings.</h3>
                <p>New resident submissions will appear under Pending for your review.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="dashboard-content">
            {bookings.length > 0 ? (
              <section className="panel">
                <div className="activity-list activity-list-large">
                  {bookings.map((b) => (
                    <div className="booking-row" key={b.id}>
                      <img src={b.listingImage} alt={b.listingTitle} />
                      <div className="booking-main">
                        <div>
                          <strong>{b.listingTitle}</strong>
                          <span className="status-pill status-confirmed">{b.mode}</span>
                        </div>
                        <p>
                          <CalendarDays size={13} /> {formatDate(b.start)} → {formatDate(b.end)} · Order{' '}
                          {b.orderId.slice(-10).toUpperCase()}
                        </p>
                        <p>
                          <Phone size={13} /> {b.customer.name} ({formatIndianMobile(b.customer.phone)}) ·{' '}
                          {b.customer.tower || ''} {b.customer.flat ? `Flat ${b.customer.flat}` : ''}
                        </p>
                      </div>
                      <div className="booking-amount">
                        <span>Total</span>
                        <strong>{b.total === 0 ? 'Free' : formatINR(b.total)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : (
              <div className="dashboard-empty">
                <span><CalendarDays size={28} /></span>
                <h3>No bookings yet.</h3>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
