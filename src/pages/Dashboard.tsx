import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Heart,
  ListChecks,
  LocateFixed,
  LogOut,
  MessageCircle,
  Package,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { ListingCard } from '../components/ListingCard'
import { useApp } from '../store'
import {
  bookingWhatsappLink,
  categoryBySlug,
  formatDate,
  formatIndianMobile,
  formatINR,
  isValidIndianMobile,
  normalizeIndianMobile,
  societyBroadcastMessage,
  societyBySlug,
  societyGroupBroadcastUrl,
} from '../lib'
import type { Booking, Listing } from '../types'

type Tab = 'listings' | 'bookings' | 'saved'

const tabs: Array<{ id: Tab; label: string; icon: typeof ListChecks }> = [
  { id: 'listings', label: 'My Listings', icon: ListChecks },
  { id: 'bookings', label: 'My Bookings', icon: CalendarDays },
  { id: 'saved', label: 'Saved', icon: Heart },
]

export function Dashboard() {
  const {
    accountUser,
    loginWithPhone,
    logout,
    listings,
    getListing,
    bookings: localBookings,
    wishlist,
    activeSociety,
    userLocation,
    locating,
    detectUserLocation,
    exchangeRadiusKm,
    notify,
  } = useApp()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const initialTab = params.get('tab') as Tab | null
  const justBookedOrderId = params.get('booked')
  const [tab, setTab] = useState<Tab>(
    initialTab && tabs.some((item) => item.id === initialTab) ? initialTab : 'listings',
  )

  // Phone login form state
  const [loginName, setLoginName] = useState('')
  const [loginPhone, setLoginPhone] = useState('')
  const [loginError, setLoginError] = useState('')

  // Live account data fetched by mobile number
  const [accountListings, setAccountListings] = useState<Listing[]>([])
  const [accountBookings, setAccountBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(false)

  const fetchAccount = useCallback(async (phone: string) => {
    setLoading(true)
    try {
      const response = await fetch(`/api/account?phone=${encodeURIComponent(phone)}`)
      if (!response.ok) return
      const data = (await response.json()) as { listings?: Listing[]; bookings?: Booking[] }
      setAccountListings(Array.isArray(data.listings) ? data.listings : [])
      setAccountBookings(Array.isArray(data.bookings) ? data.bookings : [])
    } catch {
      // Offline fallback: keep local state.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (accountUser?.phone) {
      fetchAccount(accountUser.phone)
    } else {
      setAccountListings([])
      setAccountBookings([])
    }
  }, [accountUser?.phone, fetchAccount])

  function chooseTab(nextTab: Tab) {
    setTab(nextTab)
    const next = new URLSearchParams(params)
    if (nextTab === 'listings') next.delete('tab')
    else next.set('tab', nextTab)
    setParams(next, { replace: true })
  }

  function handleSignIn(event: FormEvent) {
    event.preventDefault()
    const cleanPhone = normalizeIndianMobile(loginPhone)
    if (loginName.trim().length < 2) {
      setLoginError('Please enter your name (at least 2 characters).')
      return
    }
    if (!isValidIndianMobile(cleanPhone)) {
      setLoginError('Enter a valid 10-digit Indian mobile number (starting with 6–9).')
      return
    }
    setLoginError('')
    loginWithPhone({
      name: loginName.trim(),
      phone: cleanPhone,
    })
    navigate('/')
  }

  const savedListings = listings.filter((listing) => wishlist.includes(listing.id))

  if (!accountUser) {
    const phoneValid = isValidIndianMobile(loginPhone)
    return (
      <main id="main" className="page-shell dashboard-page">
        <div className="container">
          <div className="account-signin-wrap">
            <div className="account-signin-card">
              <span className="eyebrow">Resident Account</span>
              <h1>Sign in with your mobile number.</h1>
              <p>
                View your submitted listings, track admin verification status, and manage
                your {activeSociety.name} bookings in one place.
              </p>

              <form onSubmit={handleSignIn} className="checkout-form">
                <label className="field field-full">
                  <span>Your name</span>
                  <input
                    value={loginName}
                    onChange={(event) => setLoginName(event.target.value)}
                    placeholder="Your full name"
                    maxLength={60}
                    required
                  />
                </label>

                <label className="field field-full">
                  <span>10-digit mobile number</span>
                  <div className="phone-field">
                    <span>+91</span>
                    <input
                      value={loginPhone}
                      onChange={(event) => setLoginPhone(normalizeIndianMobile(event.target.value))}
                      inputMode="numeric"
                      pattern="[6-9][0-9]{9}"
                      maxLength={10}
                      placeholder="9876543210"
                      required
                    />
                  </div>
                  {loginPhone.length > 0 && !phoneValid && (
                    <small style={{ color: '#c43e2f' }}>
                      Enter a valid 10-digit Indian mobile number (starts with 6–9)
                    </small>
                  )}
                </label>

                <div className="field field-full">
                  <span>Current location (to show items within {exchangeRadiusKm} km)</span>
                  <button
                    type="button"
                    className="button button-outline location-gps-btn"
                    onClick={() => detectUserLocation()}
                    disabled={locating}
                  >
                    <LocateFixed size={16} />
                    {locating
                      ? 'Detecting your current location…'
                      : userLocation.source === 'gps'
                        ? `Location captured · ${userLocation.label}`
                        : 'Share my current location'}
                  </button>
                  <small style={{ color: 'var(--muted)' }}>
                    Society & flat details are only asked when you list an item.
                  </small>
                </div>

                {loginError && <p className="form-error" role="alert">{loginError}</p>}

                <button
                  type="submit"
                  className="button button-primary button-lg"
                  disabled={loginName.trim().length < 2 || !phoneValid}
                >
                  <Phone size={17} /> Continue to my account <ArrowRight size={17} />
                </button>
              </form>

              <p className="publish-fineprint">
                <ShieldCheck size={14} /> Use the same mobile number you entered when listing or booking an item.
              </p>
            </div>
          </div>
        </div>
      </main>
    )
  }

  const pendingListings = accountListings.filter((item) => item.approvalStatus === 'pending')
  const approvedListings = accountListings.filter(
    (item) => item.approvalStatus !== 'pending' && item.approvalStatus !== 'rejected',
  )
  const rejectedListings = accountListings.filter((item) => item.approvalStatus === 'rejected')

  // Merge server bookings for this phone with any local bookings for this phone
  const bookingMap = new Map<string, Booking>()
  for (const b of accountBookings) bookingMap.set(b.orderId || b.id, b)
  for (const b of localBookings) {
    if (normalizeIndianMobile(b.customer?.phone || '') === accountUser.phone) {
      bookingMap.set(b.orderId || b.id, b)
    }
  }
  const mergedBookings = [...bookingMap.values()]

  return (
    <main id="main" className="page-shell dashboard-page">
      <div className="container">
        <div className="dashboard-head">
          <div>
            <span className="eyebrow">Resident Account · {activeSociety.name}</span>
            <h1>Hi, {accountUser.name.split(' ')[0]}.</h1>
            <p>
              {formatIndianMobile(accountUser.phone)}
              {accountUser.flat ? ` · ${accountUser.flat}` : ''}
            </p>
          </div>
          <div className="dashboard-head-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={() => fetchAccount(accountUser.phone)}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
            </button>
            <Link to="/list" className="button button-primary">
              <Plus size={17} /> List an item
            </Link>
            <button type="button" className="button button-ghost" onClick={logout}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>

        <div className="stat-grid">
          <article className="stat-card">
            <span className="stat-icon stat-icon-yellow"><Clock3 size={18} /></span>
            <span className="stat-label">Pending verification</span>
            <strong>{pendingListings.length}</strong>
            <span className="stat-trend">Awaiting admin approval</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon stat-icon-mint"><CheckCircle2 size={18} /></span>
            <span className="stat-label">Live listings</span>
            <strong>{approvedListings.length}</strong>
            <span className="stat-trend">Visible within 1 km</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon stat-icon-coral"><CalendarDays size={18} /></span>
            <span className="stat-label">My bookings</span>
            <strong>{mergedBookings.length}</strong>
            <span className="stat-trend">Confirmed rentals</span>
          </article>
          <article className="stat-card">
            <span className="stat-icon"><Heart size={18} /></span>
            <span className="stat-label">Saved items</span>
            <strong>{savedListings.length}</strong>
            <span className="stat-trend">Your shortlist</span>
          </article>
        </div>

        <div className="dashboard-tabs" role="tablist" aria-label="Account sections">
          {tabs.map((item) => {
            const Icon = item.icon
            const count =
              item.id === 'listings'
                ? accountListings.length
                : item.id === 'bookings'
                  ? mergedBookings.length
                  : wishlist.length
            return (
              <button
                type="button"
                key={item.id}
                className={tab === item.id ? 'active' : ''}
                onClick={() => chooseTab(item.id)}
                role="tab"
                aria-selected={tab === item.id}
              >
                <Icon size={16} />
                {item.label}
                {count > 0 && <span>{count}</span>}
              </button>
            )
          })}
        </div>

        {tab === 'listings' && (
          <div className="dashboard-content">
            {pendingListings.length > 0 && (
              <section className="panel" style={{ marginBottom: 20 }}>
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">Awaiting Admin Verification</span>
                    <h3>Pending review ({pendingListings.length})</h3>
                  </div>
                  <span className="status-pill status-tomorrow">
                    <Clock3 size={12} /> Under review
                  </span>
                </div>
                <p style={{ marginBottom: 14, color: 'var(--muted)', fontSize: 14 }}>
                  Every new listing is checked by our admin team before appearing publicly so neighbours can trust every item.
                </p>
                <div className="activity-list activity-list-large">
                  {pendingListings.map((item) => {
                    const society = societyBySlug[item.societyId]?.name ?? activeSociety.name
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.image} alt={item.title} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.title}</strong>
                            <span className="status-pill status-tomorrow">Pending verification</span>
                          </div>
                          <p>
                            {categoryBySlug[item.category]?.name ?? item.category} · {item.condition} · {item.location}, {society}
                          </p>
                          <p>
                            {item.listingType === 'donate' || item.pricePerDay === 0
                              ? 'Free donation (₹0)'
                              : `${formatINR(item.pricePerDay)}/day · ${formatINR(item.deposit)} deposit`}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            <div className="tab-head">
              <div>
                <h2>Live & verified listings</h2>
                <p>
                  {approvedListings.length > 0
                    ? `${approvedListings.length} approved and visible to neighbours within 1 km.`
                    : 'No verified listings live yet.'}
                </p>
              </div>
              <Link to="/list" className="button button-primary"><Plus size={16} /> New listing</Link>
            </div>

            {approvedListings.length > 0 ? (
              <section className="panel">
                <div className="activity-list activity-list-large">
                  {approvedListings.map((item) => {
                    const society = societyBySlug[item.societyId]?.name ?? activeSociety.name
                    const listingUrl = `${window.location.origin}/item/${item.id}`
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.image} alt={item.title} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.title}</strong>
                            <span className="status-pill status-confirmed">
                              <BadgeCheck size={12} /> Verified & Live
                            </span>
                          </div>
                          <p>
                            {categoryBySlug[item.category]?.name ?? item.category} · {item.condition} · {item.location}, {society}
                          </p>
                          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                            <Link to={`/item/${item.id}`} className="text-link">
                              View listing <ArrowUpRight size={14} />
                            </Link>
                            <a
                              href={societyGroupBroadcastUrl(item, society, listingUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-link"
                            >
                              <MessageCircle size={14} /> Broadcast on WhatsApp
                            </a>
                            <button
                              type="button"
                              className="text-link"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    societyBroadcastMessage(item, society, listingUrl),
                                  )
                                  notify('Broadcast message copied!', 'info')
                                } catch {
                                  notify('Could not copy message.', 'info')
                                }
                              }}
                            >
                              Copy text
                            </button>
                          </div>
                        </div>
                        <div className="booking-amount">
                          <span>{item.listingType === 'donate' || item.pricePerDay === 0 ? 'Donation' : 'Daily rent'}</span>
                          <strong>
                            {item.listingType === 'donate' || item.pricePerDay === 0
                              ? 'Free'
                              : formatINR(item.pricePerDay)}
                          </strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : pendingListings.length === 0 ? (
              <div className="dashboard-empty">
                <span><Package size={28} /></span>
                <h3>You haven't listed anything yet.</h3>
                <p>Rent out toys, board games, or DIY tools — or donate books & clothes to your society.</p>
                <Link to="/list" className="button button-primary">List your first item <ArrowRight size={16} /></Link>
              </div>
            ) : null}

            {rejectedListings.length > 0 && (
              <section className="panel" style={{ marginTop: 20 }}>
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">Not Approved</span>
                    <h3>Needs changes ({rejectedListings.length})</h3>
                  </div>
                </div>
                <div className="activity-list">
                  {rejectedListings.map((item) => (
                    <div className="activity-row" key={item.id}>
                      <img src={item.image} alt={item.title} />
                      <div className="activity-main">
                        <strong>{item.title}</strong>
                        <span>{item.condition} · {item.location}</span>
                      </div>
                      <span className="status-pill status-returned">
                        <XCircle size={12} /> Not approved
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === 'bookings' && (
          <div className="dashboard-content">
            {justBookedOrderId && (
              <div
                className="panel"
                style={{
                  marginBottom: 18,
                  background: '#eef7f0',
                  borderColor: '#b7dec0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <CheckCircle2 size={22} style={{ color: '#1b6d3c', flexShrink: 0 }} />
                <div>
                  <strong style={{ display: 'block', color: 'var(--forest)' }}>
                    Payment confirmed — you&apos;re booked!
                  </strong>
                  <span style={{ fontSize: 13.5, color: 'var(--ink-soft)' }}>
                    Next step: tap <strong>Chat with lender</strong> below to coordinate direct pickup on WhatsApp.
                  </span>
                </div>
              </div>
            )}

            <div className="tab-head">
              <div>
                <h2>My Bookings</h2>
                <p>Rentals and claims booked with {formatIndianMobile(accountUser.phone)}.</p>
              </div>
              <span className="tab-head-note"><ShieldCheck size={15} /> Deposit protected</span>
            </div>

            {mergedBookings.length > 0 ? (
              <section className="panel bookings-panel">
                <div className="activity-list activity-list-large">
                  {mergedBookings.map((item) => {
                    const matchedListing = getListing(item.listingId)
                    const societyName = matchedListing
                      ? societyBySlug[matchedListing.societyId]?.name
                      : activeSociety.name
                    const flatInfo =
                      item.customer?.tower && item.customer?.flat
                        ? `${item.customer.tower}, Flat ${item.customer.flat}`
                        : undefined
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.listingImage} alt={item.listingTitle} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.listingTitle}</strong>
                            <span className="status-pill status-confirmed">Confirmed</span>
                          </div>
                          <p><CalendarDays size={13} /> {formatDate(item.start)} → {formatDate(item.end)}</p>
                          <p>Order: {item.orderId.slice(-10).toUpperCase()} · {item.mode === 'cashfree' ? 'Paid via Cashfree' : 'Pay at handover'}</p>
                          {matchedListing && (
                            <div style={{ marginTop: 10 }}>
                              <a
                                href={bookingWhatsappLink(
                                  matchedListing,
                                  item.start,
                                  item.end,
                                  flatInfo,
                                  societyName,
                                )}
                                target="_blank"
                                rel="noreferrer"
                                className="button button-whatsapp"
                                style={{ padding: '8px 14px', fontSize: 13 }}
                              >
                                <MessageCircle size={15} /> Chat with {matchedListing.owner.name.split(' ')[0]} on WhatsApp
                              </a>
                            </div>
                          )}
                        </div>
                        <div className="booking-amount">
                          <span>Total</span>
                          <strong>{item.total === 0 ? 'Free' : formatINR(item.total)}</strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : (
              <div className="dashboard-empty">
                <span><CalendarDays size={28} /></span>
                <h3>No bookings yet.</h3>
                <p>Browse rentals available within 1 km of {activeSociety.name}.</p>
                <Link to="/browse" className="button button-primary">Browse items <ArrowRight size={16} /></Link>
              </div>
            )}
          </div>
        )}

        {tab === 'saved' && (
          <div className="dashboard-content">
            <div className="tab-head">
              <div>
                <h2>Saved for later</h2>
                <p>{savedListings.length} {savedListings.length === 1 ? 'item' : 'items'} on your shortlist.</p>
              </div>
              <Link to="/browse" className="button button-outline">Browse more <ArrowRight size={15} /></Link>
            </div>

            {savedListings.length > 0 ? (
              <div className="listing-grid dashboard-listing-grid">
                {savedListings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
              </div>
            ) : (
              <div className="dashboard-empty">
                <span><Heart size={28} /></span>
                <h3>Nothing saved yet.</h3>
                <p>Tap the heart on any listing to keep it here for later.</p>
                <Link to="/browse" className="button button-primary">Find something good <ArrowRight size={16} /></Link>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
