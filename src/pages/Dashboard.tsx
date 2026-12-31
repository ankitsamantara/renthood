import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  CreditCard,
  Heart,
  HeartHandshake,
  IndianRupee,
  Info,
  ListChecks,
  LocateFixed,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { ListingCard } from '../components/ListingCard'
import { useApp } from '../store'
import {
  bookingWhatsappLink,
  calculateCrvPricing,
  categoryBySlug,
  CONDITIONS,
  DEFAULT_CATEGORY_MRP,
  formatDate,
  formatIndianMobile,
  formatINR,
  isValidIndianMobile,
  normalizeIndianMobile,
  societyBySlug,
  societyGroupBroadcastUrl,
  SUPPORT_WHATSAPP_NUMBER,
  toISODate,
  whatsappLink,
} from '../lib'
import type { Booking, Listing } from '../types'

type Tab = 'listings' | 'bookings' | 'earnings' | 'saved'

interface AccountEarnings {
  totalGross: number
  totalNet: number
  platformFee: number
  rentalCount: number
  byListing: Record<string, { gross: number; net: number; count: number }>
}

const emptyEarnings: AccountEarnings = {
  totalGross: 0,
  totalNet: 0,
  platformFee: 0,
  rentalCount: 0,
  byListing: {},
}

const tabs: Array<{ id: Tab; label: string; icon: typeof ListChecks }> = [
  { id: 'listings', label: 'My Listings', icon: ListChecks },
  { id: 'bookings', label: 'My Bookings', icon: CalendarDays },
  { id: 'earnings', label: 'Earnings', icon: IndianRupee },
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
    societies,
    activeSociety,
    setSociety,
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
  const nextPath = params.get('next') || '/'

  // Live account data fetched by mobile number
  const [accountListings, setAccountListings] = useState<Listing[]>([])
  const [accountBookings, setAccountBookings] = useState<Booking[]>([])
  const [listingBookings, setListingBookings] = useState<Booking[]>([])
  const [lenderBookings, setLenderBookings] = useState<Booking[]>([])
  const [earnings, setEarnings] = useState<AccountEarnings>(emptyEarnings)
  const [loading, setLoading] = useState(false)

  // Lender edit / cancel / renew listing state (2-step modal mirroring ListItem)
  const [editingListing, setEditingListing] = useState<Listing | null>(null)
  const [editStep, setEditStep] = useState<1 | 2>(1)
  const [editIncludes, setEditIncludes] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editCondition, setEditCondition] = useState('')
  const [editSocietySlug, setEditSocietySlug] = useState(activeSociety.slug)
  const [editLocation, setEditLocation] = useState('')
  const [renewingId, setRenewingId] = useState<string | null>(null)
  const [renewOpenId, setRenewOpenId] = useState<string | null>(null)
  const [editPrice, setEditPrice] = useState(0)
  const [editThreeDayPrice, setEditThreeDayPrice] = useState(0)
  const [editWeeklyPrice, setEditWeeklyPrice] = useState(0)
  const [editMonthlyPrice, setEditMonthlyPrice] = useState(0)
  const [editDeposit, setEditDeposit] = useState(0)
  const [editThreeDayDeposit, setEditThreeDayDeposit] = useState(0)
  const [editWeeklyDeposit, setEditWeeklyDeposit] = useState(0)
  const [editMonthlyDeposit, setEditMonthlyDeposit] = useState(0)
  const [editAvailableFrom, setEditAvailableFrom] = useState('')
  const [editAvailableTo, setEditAvailableTo] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<{ message: string; contactAdmin?: boolean } | null>(null)
  const [actionAlert, setActionAlert] = useState<{ message: string; contactAdmin?: boolean; listingTitle?: string } | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [todayIso] = useState(() => toISODate(new Date()))
  const [neighborhoodOpen, setNeighborhoodOpen] = useState(false)
  const [howItWorksOpen, setHowItWorksOpen] = useState(() => params.get('how') === '1')

  useEffect(() => {
    if (params.get('how') === '1') {
      setHowItWorksOpen(true)
    }
  }, [params])

  const fetchAccount = useCallback(async (phone: string) => {
    setLoading(true)
    try {
      const response = await fetch(`/api/account?phone=${encodeURIComponent(phone)}`)
      if (!response.ok) return
      const data = (await response.json()) as {
        listings?: Listing[]
        bookings?: Booking[]
        listingBookings?: Booking[]
        lenderBookings?: Booking[]
        earnings?: AccountEarnings
      }
      setAccountListings(Array.isArray(data.listings) ? data.listings : [])
      setAccountBookings(Array.isArray(data.bookings) ? data.bookings : [])
      setListingBookings(Array.isArray(data.listingBookings) ? data.listingBookings : [])
      setLenderBookings(Array.isArray(data.lenderBookings) ? data.lenderBookings : [])
      setEarnings(data.earnings || emptyEarnings)
    } catch {
      // Offline fallback: keep local state.
    } finally {
      setLoading(false)
    }
  }, [])

  function openEditModal(item: Listing) {
    const rec = calculateCrvPricing(
      item.category,
      item.condition || 'Very good',
      DEFAULT_CATEGORY_MRP[item.category] ?? 2000,
    )
    const daily = item.pricePerDay || rec.recommendedDaily
    const dep = item.deposit ?? rec.recommendedDeposit
    setEditingListing(item)
    setEditStep(1)
    setEditIncludes(item.includes || '')
    setEditDescription(item.description || '')
    setEditCondition(item.condition || 'Very good')
    setEditSocietySlug(item.societyId || activeSociety.slug)
    setEditLocation(item.location || '')
    setEditPrice(daily)
    setEditThreeDayPrice(item.threeDayPrice ?? Math.round((daily * 2.5) / 10) * 10)
    setEditWeeklyPrice(item.weeklyPrice ?? Math.round((daily * 3.5) / 10) * 10)
    setEditMonthlyPrice(item.monthlyPrice ?? Math.round((daily * 9) / 10) * 10)
    setEditDeposit(dep)
    setEditThreeDayDeposit(item.threeDayDeposit ?? dep)
    setEditWeeklyDeposit(item.weeklyDeposit ?? Math.round((dep * 1.15) / 50) * 50)
    setEditMonthlyDeposit(item.monthlyDeposit ?? Math.round((dep * 1.35) / 50) * 50)
    setEditAvailableFrom(item.availableFrom || todayIso)
    setEditAvailableTo(item.availableTo || '')
    setEditError(null)
    setActionAlert(null)
  }

  async function saveListingEdits(event: FormEvent) {
    event.preventDefault()
    if (!editingListing || !accountUser || editSaving) return
    setEditSaving(true)
    setEditError(null)
    try {
      const isDonate = editingListing.listingType === 'donate'
      const response = await fetch(`/api/listings/${encodeURIComponent(editingListing.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: accountUser.phone,
          includes: editIncludes.trim(),
          description: editDescription.trim(),
          condition: editCondition,
          societyId: editSocietySlug,
          location: editLocation,
          pricePerDay: isDonate ? 0 : editPrice,
          threeDayPrice: isDonate ? 0 : editThreeDayPrice,
          weeklyPrice: isDonate ? 0 : editWeeklyPrice,
          monthlyPrice: isDonate ? 0 : editMonthlyPrice,
          deposit: isDonate ? 0 : editDeposit,
          threeDayDeposit: isDonate ? 0 : editThreeDayDeposit,
          weeklyDeposit: isDonate ? 0 : editWeeklyDeposit,
          monthlyDeposit: isDonate ? 0 : editMonthlyDeposit,
          availableFrom: editAvailableFrom || '',
          availableTo: editAvailableTo || '',
          availableToday: !editAvailableFrom || editAvailableFrom <= todayIso,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        listing?: Listing
        error?: string
        contactAdmin?: boolean
      }
      if (!response.ok) {
        setEditError({
          message: data.error || 'Could not save changes to this listing.',
          contactAdmin: data.contactAdmin,
        })
        return
      }
      setEditingListing(null)
      notify('Listing updated!', 'success')
      fetchAccount(accountUser.phone)
    } catch {
      setEditError({ message: 'Network error while saving changes. Please try again.' })
    } finally {
      setEditSaving(false)
    }
  }

  async function cancelListing(item: Listing) {
    if (!accountUser || cancellingId) return
    setCancellingId(item.id)
    setActionAlert(null)
    try {
      const response = await fetch(
        `/api/listings/${encodeURIComponent(item.id)}?phone=${encodeURIComponent(accountUser.phone)}`,
        { method: 'DELETE' },
      )
      const data = (await response.json().catch(() => ({}))) as {
        error?: string
        contactAdmin?: boolean
      }
      if (!response.ok) {
        setActionAlert({
          message: data.error || 'Could not cancel this listing.',
          contactAdmin: data.contactAdmin,
          listingTitle: item.title,
        })
        setConfirmCancelId(null)
        return
      }
      setConfirmCancelId(null)
      setAccountListings((current) => current.filter((l) => l.id !== item.id))
      notify('Listing cancelled and removed.', 'info')
    } catch {
      setActionAlert({
        message: 'Network error while cancelling this listing. Please try again.',
        listingTitle: item.title,
      })
    } finally {
      setCancellingId(null)
    }
  }

  async function renewListing(item: Listing, daysToAdd: number | null) {
    if (!accountUser || renewingId) return
    setRenewingId(item.id)
    setActionAlert(null)
    const nextEnd =
      daysToAdd === null
        ? ''
        : toISODate(new Date(Date.now() + daysToAdd * 86_400_000))
    try {
      const response = await fetch(`/api/listings/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: accountUser.phone,
          availableFrom: todayIso,
          availableTo: nextEnd,
          availableToday: true,
        }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) {
        setActionAlert({
          message: data.error || 'Could not renew this listing.',
          listingTitle: item.title,
        })
        return
      }
      setRenewOpenId(null)
      notify(
        daysToAdd === null
          ? `"${item.title}" renewed (available ongoing)!`
          : `"${item.title}" renewed for ${daysToAdd} days!`,
        'success',
      )
      fetchAccount(accountUser.phone)
    } catch {
      setActionAlert({
        message: 'Network error while renewing this listing. Please try again.',
        listingTitle: item.title,
      })
    } finally {
      setRenewingId(null)
    }
  }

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
    navigate(nextPath)
  }

  const savedListings = listings.filter((listing) => wishlist.includes(listing.id))

  const accountInfoCard = (
    <section className="account-info-card" aria-label="Neighborhood, rules and support">
      <button
        type="button"
        className="account-info-row"
        onClick={() => setNeighborhoodOpen((open) => !open)}
        aria-expanded={neighborhoodOpen}
      >
        <span className="account-info-icon account-info-icon-pin" aria-hidden="true">
          <MapPin size={19} />
        </span>
        <span className="account-info-copy">
          <strong>Neighborhood &amp; Radius</strong>
          <span>{activeSociety.name} · {exchangeRadiusKm} km</span>
        </span>
        <span className="account-info-action">
          <ChevronRight size={17} style={{ transform: neighborhoodOpen ? 'rotate(90deg)' : undefined, transition: 'transform 0.16s ease' }} />
        </span>
      </button>

      {neighborhoodOpen && (
        <div className="account-neighborhood-drawer">
          <button
            type="button"
            className="button button-outline"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => detectUserLocation()}
            disabled={locating}
          >
            <LocateFixed size={15} />
            {locating
              ? 'Detecting your location…'
              : userLocation.source === 'gps'
                ? `GPS active · ${userLocation.label}`
                : 'Use my current GPS location'}
          </button>
          <div className="account-society-chips" role="group" aria-label="Choose society">
            {societies.map((society) => (
              <button
                key={society.slug}
                type="button"
                className={`account-society-chip ${society.slug === activeSociety.slug ? 'active' : ''}`}
                onClick={() => {
                  setSociety(society.slug)
                  setNeighborhoodOpen(false)
                }}
              >
                {society.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        className="account-info-row"
        onClick={() => setHowItWorksOpen(true)}
      >
        <span className="account-info-icon account-info-icon-shield" aria-hidden="true">
          <ShieldCheck size={19} />
        </span>
        <span className="account-info-copy">
          <strong>How RentHood Works</strong>
          <span>Deposits, handover &amp; safety rules</span>
        </span>
        <span className="account-info-action">
          <ChevronRight size={17} />
        </span>
      </button>

      <a
        href={whatsappLink(
          'Hi Vinod! I have a question about RentHood.',
          SUPPORT_WHATSAPP_NUMBER,
        )}
        target="_blank"
        rel="noreferrer"
        className="account-info-row"
      >
        <span className="account-info-icon account-info-icon-whatsapp" aria-hidden="true">
          <MessageCircle size={19} />
        </span>
        <span className="account-info-copy">
          <strong>Chat with us on WhatsApp</strong>
          <span>Usually replies in under 5 mins</span>
        </span>
        <span className="account-info-action account-info-action-green">
          Open <ChevronRight size={15} />
        </span>
      </a>
    </section>
  )

  const howItWorksModal = howItWorksOpen ? (
    <div
      className="checkout-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-renthood-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) setHowItWorksOpen(false)
      }}
    >
      <div className="edit-listing-modal" style={{ maxWidth: 500 }}>
        <div className="edit-listing-modal-head">
          <div>
            <span className="eyebrow">Deposits, handover &amp; safety</span>
            <h3 id="how-renthood-title">How RentHood Works</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close How RentHood Works"
            onClick={() => setHowItWorksOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="how-sheet-steps">
          <div className="how-sheet-step">
            <span className="how-sheet-step-icon"><Search size={17} /></span>
            <div>
              <strong>1. Find it right in your society</strong>
              <p>Browse verified items from neighbours within {exchangeRadiusKm} km — toys, board games, tools, books &amp; essentials.</p>
            </div>
          </div>
          <div className="how-sheet-step">
            <span className="how-sheet-step-icon"><CreditCard size={17} /></span>
            <div>
              <strong>2. Book &amp; pay safely via UPI</strong>
              <p>Pay rent plus a 100% refundable security deposit upfront. Pickup details and lender WhatsApp unlock immediately.</p>
            </div>
          </div>
          <div className="how-sheet-step">
            <span className="how-sheet-step-icon"><HeartHandshake size={17} /></span>
            <div>
              <strong>3. Direct gate / doorstep handover</strong>
              <p>Coordinate pickup directly with your neighbour on WhatsApp. Return on time and your deposit is refunded in full.</p>
            </div>
          </div>
        </div>

        <div className="how-sheet-rules">
          <span><BadgeCheck size={15} /> Free cancellation up to 1 day before renting (23:59 hrs).</span>
          <span><ShieldCheck size={15} /> Every listing is reviewed by our admin team before going live.</span>
          <span><IndianRupee size={15} /> Lenders are paid automatically when their item is rented (10% platform fee).</span>
        </div>

        <button
          type="button"
          className="button button-primary"
          style={{ width: '100%', justifyContent: 'center' }}
          onClick={() => setHowItWorksOpen(false)}
        >
          Got it
        </button>
      </div>
    </div>
  ) : null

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
                    Society &amp; tower details are only asked when you list an item.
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
                <ShieldCheck size={14} /> Your name and mobile number are locked automatically on all your listings.
              </p>
            </div>

            {accountInfoCard}
          </div>
        </div>
        {howItWorksModal}
      </main>
    )
  }

  const pendingListings = accountListings.filter((item) => item.approvalStatus === 'pending')
  const allApproved = accountListings.filter(
    (item) => item.approvalStatus !== 'pending' && item.approvalStatus !== 'rejected',
  )
  const expiredListings = allApproved.filter(
    (item) => Boolean(item.availableTo) && String(item.availableTo) < todayIso,
  )
  const approvedListings = allApproved.filter(
    (item) => !item.availableTo || String(item.availableTo) >= todayIso,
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

        <div className="stat-grid stat-grid-5">
          <article
            className="stat-card stat-card-earnings"
            role="button"
            tabIndex={0}
            onClick={() => chooseTab('earnings')}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                chooseTab('earnings')
              }
            }}
          >
            <span className="stat-icon stat-icon-mint"><IndianRupee size={18} /></span>
            <span className="stat-label">Total earnings</span>
            <strong>{formatINR(earnings.totalNet)}</strong>
            <span className="stat-trend">
              {earnings.rentalCount > 0
                ? `Net after 10% fee · ${earnings.rentalCount} ${earnings.rentalCount === 1 ? 'rental' : 'rentals'}`
                : 'Net take-home from listings'}
            </span>
          </article>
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
                  : item.id === 'earnings'
                    ? earnings.rentalCount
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
            {actionAlert && (
              <div className="lender-conflict-alert" role="alert">
                <div>
                  <strong>Action blocked due to active paid booking</strong>
                  <p>{actionAlert.message}</p>
                </div>
                <div className="lender-conflict-actions">
                  {actionAlert.contactAdmin && (
                    <a
                      href={whatsappLink(
                        `Hi Vinod! I need admin help modifying/cancelling my listing "${actionAlert.listingTitle || ''}" (${formatIndianMobile(accountUser.phone)}).`,
                        SUPPORT_WHATSAPP_NUMBER,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-whatsapp"
                      style={{ padding: '8px 14px', fontSize: 13 }}
                    >
                      <MessageCircle size={15} /> Contact Admin on WhatsApp
                    </a>
                  )}
                  <button
                    type="button"
                    className="button button-ghost"
                    style={{ padding: '8px 12px', fontSize: 13 }}
                    onClick={() => setActionAlert(null)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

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
                          <div className="listing-manage-actions">
                            <button
                              type="button"
                              className="text-link"
                              onClick={() => openEditModal(item)}
                            >
                              <Pencil size={14} /> Edit listing
                            </button>
                            {confirmCancelId === item.id ? (
                              <span className="cancel-confirm-inline">
                                <span>Cancel this listing?</span>
                                <button
                                  type="button"
                                  className="text-link danger-link"
                                  disabled={cancellingId === item.id}
                                  onClick={() => cancelListing(item)}
                                >
                                  {cancellingId === item.id ? 'Cancelling…' : 'Yes, cancel'}
                                </button>
                                <button
                                  type="button"
                                  className="text-link"
                                  onClick={() => setConfirmCancelId(null)}
                                >
                                  Keep
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="text-link danger-link"
                                onClick={() => setConfirmCancelId(item.id)}
                              >
                                <Trash2 size={14} /> Cancel listing
                              </button>
                            )}
                          </div>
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
                    const activeForListing = listingBookings.filter((b) => b.listingId === item.id)
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.image} alt={item.title} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.title}</strong>
                            <span className="status-pill status-confirmed">
                              <BadgeCheck size={12} /> Verified & Live
                            </span>
                            {activeForListing.length > 0 && (
                              <span className="status-pill status-tomorrow">
                                {activeForListing.length} active {activeForListing.length === 1 ? 'booking' : 'bookings'}
                              </span>
                            )}
                            {(earnings.byListing[item.id]?.net ?? 0) > 0 && (
                              <span className="status-pill status-confirmed">
                                Earned {formatINR(earnings.byListing[item.id].net)}
                              </span>
                            )}
                          </div>
                          <p>
                            {categoryBySlug[item.category]?.name ?? item.category} · {item.condition} · {item.location}, {society}
                          </p>
                          {(item.availableFrom || item.availableTo) && (
                            <p style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                              <CalendarDays size={12} /> Available: {item.availableFrom ? formatDate(item.availableFrom) : 'Now'}
                              {item.availableTo ? ` – ${formatDate(item.availableTo)}` : ' onwards'}
                            </p>
                          )}
                          <div className="listing-manage-actions">
                            <Link to={`/item/${item.id}`} className="text-link">
                              View listing <ArrowUpRight size={14} />
                            </Link>
                            <a
                              href={societyGroupBroadcastUrl(item, society, listingUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-link"
                            >
                              <MessageCircle size={14} /> Share listing on WhatsApp
                            </a>
                            <button
                              type="button"
                              className="text-link"
                              onClick={() => openEditModal(item)}
                            >
                              <Pencil size={14} /> Edit listing
                            </button>
                            {confirmCancelId === item.id ? (
                              <span className="cancel-confirm-inline">
                                <span>Cancel this listing?</span>
                                <button
                                  type="button"
                                  className="text-link danger-link"
                                  disabled={cancellingId === item.id}
                                  onClick={() => cancelListing(item)}
                                >
                                  {cancellingId === item.id ? 'Cancelling…' : 'Yes, cancel'}
                                </button>
                                <button
                                  type="button"
                                  className="text-link"
                                  onClick={() => setConfirmCancelId(null)}
                                >
                                  Keep
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="text-link danger-link"
                                onClick={() => setConfirmCancelId(item.id)}
                              >
                                <Trash2 size={14} /> Cancel listing
                              </button>
                            )}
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
            ) : pendingListings.length === 0 && expiredListings.length === 0 ? (
              <div className="dashboard-empty">
                <span><Package size={28} /></span>
                <h3>You haven't listed anything yet.</h3>
                <p>Rent out toys, board games, or DIY tools — or donate books & clothes to your society.</p>
                <Link to="/list" className="button button-primary">List your first item <ArrowRight size={16} /></Link>
              </div>
            ) : null}

            {expiredListings.length > 0 && (
              <section className="panel" style={{ marginTop: 20 }}>
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">Expired Availability</span>
                    <h3>Expired listings ({expiredListings.length})</h3>
                  </div>
                  <span className="status-pill status-returned">Hidden from search</span>
                </div>
                <p style={{ marginBottom: 14, color: 'var(--muted)', fontSize: 14 }}>
                  These listings reached their end date and are hidden from neighbours. Renew in one click to make them live immediately — no re-verification needed.
                </p>
                <div className="activity-list activity-list-large">
                  {expiredListings.map((item) => {
                    const society = societyBySlug[item.societyId]?.name ?? activeSociety.name
                    return (
                      <div className="booking-row" key={item.id}>
                        <img src={item.image} alt={item.title} />
                        <div className="booking-main">
                          <div>
                            <strong>{item.title}</strong>
                            <span className="status-pill status-returned">
                              Expired · Ended {item.availableTo ? formatDate(item.availableTo) : ''}
                            </span>
                          </div>
                          <p>
                            {categoryBySlug[item.category]?.name ?? item.category} · {item.condition} · {item.location}, {society}
                          </p>
                          <div className="listing-manage-actions">
                            {renewOpenId === item.id ? (
                              <span className="cancel-confirm-inline" style={{ background: '#eef7f0', borderColor: '#b7dec0', color: 'var(--forest)' }}>
                                <span>Renew for:</span>
                                <button
                                  type="button"
                                  className="text-link"
                                  disabled={renewingId === item.id}
                                  onClick={() => renewListing(item, 7)}
                                >
                                  +7 days
                                </button>
                                <button
                                  type="button"
                                  className="text-link"
                                  disabled={renewingId === item.id}
                                  onClick={() => renewListing(item, 30)}
                                >
                                  +30 days
                                </button>
                                <button
                                  type="button"
                                  className="text-link"
                                  disabled={renewingId === item.id}
                                  onClick={() => renewListing(item, null)}
                                >
                                  Ongoing
                                </button>
                                <button
                                  type="button"
                                  className="text-link"
                                  onClick={() => setRenewOpenId(null)}
                                >
                                  Close
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="button button-primary"
                                style={{ padding: '7px 14px', fontSize: 13 }}
                                onClick={() => setRenewOpenId(item.id)}
                              >
                                <RefreshCw size={14} /> Renew listing
                              </button>
                            )}
                            <button
                              type="button"
                              className="text-link"
                              onClick={() => openEditModal(item)}
                            >
                              <Pencil size={14} /> Edit dates &amp; pricing
                            </button>
                            <button
                              type="button"
                              className="text-link danger-link"
                              onClick={() => cancelListing(item)}
                            >
                              <Trash2 size={14} /> Remove
                            </button>
                          </div>
                        </div>
                        <div className="booking-amount">
                          <span>Daily rent</span>
                          <strong>{item.pricePerDay === 0 ? 'Free' : formatINR(item.pricePerDay)}</strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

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

        {tab === 'earnings' && (
          <div className="dashboard-content">
            <div className="tab-head">
              <div>
                <h2>My Earnings</h2>
                <p>Rental income earned from your listed items (net after 10% platform fee).</p>
              </div>
              <Link to="/list" className="button button-primary"><Plus size={16} /> List another item</Link>
            </div>

            <div className="earnings-overview-grid">
              <div className="earnings-overview-card earnings-overview-primary">
                <span>Net earnings (your take-home)</span>
                <strong>{formatINR(earnings.totalNet)}</strong>
                <small>Across {earnings.rentalCount} {earnings.rentalCount === 1 ? 'paid rental' : 'paid rentals'}</small>
              </div>
              <div className="earnings-overview-card">
                <span>Gross rental value</span>
                <strong>{formatINR(earnings.totalGross)}</strong>
                <small>Total rent paid by borrowers</small>
              </div>
              <div className="earnings-overview-card">
                <span>Platform fee (10%)</span>
                <strong>{formatINR(earnings.platformFee)}</strong>
                <small>Covers support &amp; payment handling</small>
              </div>
            </div>

            {lenderBookings.length > 0 ? (
              <section className="panel bookings-panel">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">Payout Breakdown</span>
                    <h3>Completed &amp; confirmed rentals ({lenderBookings.length})</h3>
                  </div>
                </div>
                <div className="activity-list activity-list-large">
                  {lenderBookings.map((booking) => {
                    const gross = Math.max(0, Number(booking.subtotal) || 0)
                    const net = gross - Math.round(gross * 0.1)
                    return (
                      <div className="booking-row" key={booking.id}>
                        <img src={booking.listingImage} alt={booking.listingTitle} />
                        <div className="booking-main">
                          <div>
                            <strong>{booking.listingTitle}</strong>
                            <span className="status-pill status-confirmed">Paid rental</span>
                          </div>
                          <p>
                            <CalendarDays size={13} /> {formatDate(booking.start)} → {formatDate(booking.end)} ({booking.days} {booking.days === 1 ? 'day' : 'days'})
                          </p>
                          <p>
                            Borrower: {booking.customer?.name || 'Neighbour'} · Rent {formatINR(gross)} − 10% fee ({formatINR(gross - net)})
                          </p>
                        </div>
                        <div className="booking-amount">
                          <span>Your payout</span>
                          <strong>{formatINR(net)}</strong>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : (
              <div className="dashboard-empty">
                <span><IndianRupee size={28} /></span>
                <h3>No earnings yet.</h3>
                <p>As soon as a neighbour rents one of your listed items, your net payout will appear here.</p>
                <Link to="/list" className="button button-primary">List an item <ArrowRight size={16} /></Link>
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

      {editingListing && (() => {
        const bookedForItem = listingBookings.filter((b) => b.listingId === editingListing.id)
        const editRec = calculateCrvPricing(
          editingListing.category,
          editCondition || editingListing.condition || 'Very good',
          DEFAULT_CATEGORY_MRP[editingListing.category] ?? 2000,
        )
        const recThreeDay = Math.round((editRec.recommendedDaily * 2.5) / 10) * 10
        const recWeeklyDep = Math.min(editRec.crv, Math.round((editRec.recommendedDeposit * 1.15) / 50) * 50)
        const recMonthlyDep = Math.min(editRec.crv, Math.round((editRec.recommendedDeposit * 1.35) / 50) * 50)
        const editSocietyObj = societies.find((s) => s.slug === editSocietySlug) ?? activeSociety
        const step1Valid = editDescription.trim().length >= 4

        return (
          <div
            className="checkout-overlay"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !editSaving) setEditingListing(null)
            }}
          >
            <div className="edit-listing-modal" role="dialog" aria-modal="true" aria-label="Edit listing">
              <div className="edit-listing-modal-head">
                <div>
                  <span className="eyebrow">Edit listing · Step {editStep} of 2</span>
                  <h3>{editingListing.title}</h3>
                </div>
                <button
                  type="button"
                  className="round-action"
                  onClick={() => setEditingListing(null)}
                  aria-label="Close edit modal"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="edit-modal-stepper">
                <button
                  type="button"
                  className={editStep === 1 ? 'active' : ''}
                  onClick={() => setEditStep(1)}
                >
                  <span>1</span> Item &amp; pickup details
                </button>
                <button
                  type="button"
                  className={editStep === 2 ? 'active' : ''}
                  disabled={!step1Valid}
                  onClick={() => setEditStep(2)}
                >
                  <span>2</span> Pricing &amp; availability
                </button>
              </div>

              {bookedForItem.length > 0 && (
                <div className="edit-booked-notice">
                  <strong>Active paid bookings on this item:</strong>
                  <ul>
                    {bookedForItem.map((b) => (
                      <li key={b.id}>
                        {formatDate(b.start)} → {formatDate(b.end)} (Order {b.orderId.slice(-8).toUpperCase()})
                      </li>
                    ))}
                  </ul>
                  <small>
                    Dates already paid for by a borrower cannot be removed without contacting admin.
                  </small>
                </div>
              )}

              <form onSubmit={saveListingEdits} className="edit-listing-form">
                {editStep === 1 && (
                  <>
                    <div className="form-group-label">Item details</div>
                    <div className="form-grid">
                      <label className="field field-full">
                        <span>Listing title (locked)</span>
                        <input
                          value={editingListing.title}
                          readOnly
                          disabled
                          className="field-locked"
                        />
                      </label>
                      <label className="field field-full">
                        <span>What&apos;s included</span>
                        <input
                          value={editIncludes}
                          onChange={(event) => setEditIncludes(event.target.value)}
                          placeholder="e.g. Complete box with all pieces & manual"
                          maxLength={120}
                        />
                      </label>
                      <label className="field field-full">
                        <span>Description (min 4 characters)</span>
                        <textarea
                          rows={3}
                          value={editDescription}
                          onChange={(event) => setEditDescription(event.target.value)}
                          minLength={4}
                          maxLength={500}
                          required
                        />
                      </label>
                      <label className="field field-full">
                        <span>Condition</span>
                        <select value={editCondition} onChange={(event) => setEditCondition(event.target.value)}>
                          {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                    </div>

                    <div className="form-group-label form-group-label-spaced">Pickup location</div>
                    <div className="form-grid">
                      <label className="field">
                        <span>Society</span>
                        <select
                          value={editSocietySlug}
                          onChange={(event) => {
                            const nextSlug = event.target.value
                            setEditSocietySlug(nextSlug)
                            const nextSoc = societies.find((s) => s.slug === nextSlug)
                            if (nextSoc?.pickupSpots?.[0]) setEditLocation(nextSoc.pickupSpots[0])
                          }}
                        >
                          {societies.map((society) => (
                            <option key={society.slug} value={society.slug}>
                              {society.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Pickup tower / spot in {editSocietyObj.name}</span>
                        <select value={editLocation} onChange={(event) => setEditLocation(event.target.value)}>
                          {editSocietyObj.pickupSpots.map((spot) => (
                            <option key={spot} value={spot}>{spot}</option>
                          ))}
                          {editLocation && !editSocietyObj.pickupSpots.includes(editLocation) && (
                            <option value={editLocation}>{editLocation}</option>
                          )}
                        </select>
                      </label>
                    </div>

                    <div className="edit-listing-actions">
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => setEditingListing(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={!step1Valid}
                        onClick={() => setEditStep(2)}
                      >
                        Next: Pricing &amp; dates <ArrowRight size={16} />
                      </button>
                    </div>
                  </>
                )}

                {editStep === 2 && (
                  <>
                    {editingListing.listingType !== 'donate' && (
                      <>
                        <div className="pricing-table-card">
                          <div className="pricing-table-head">
                            <span>Rental &amp; security deposit</span>
                            <button
                              type="button"
                              className="text-link"
                              style={{ fontSize: 12 }}
                              onClick={() => {
                                setEditPrice(editRec.recommendedDaily)
                                setEditThreeDayPrice(recThreeDay)
                                setEditWeeklyPrice(editRec.weeklyRate)
                                setEditMonthlyPrice(editRec.monthlyRate)
                                setEditDeposit(editRec.recommendedDeposit)
                                setEditThreeDayDeposit(editRec.recommendedDeposit)
                                setEditWeeklyDeposit(recWeeklyDep)
                                setEditMonthlyDeposit(recMonthlyDep)
                              }}
                            >
                              Reset to recommended
                            </button>
                          </div>

                          <table className="pricing-rec-table">
                            <thead>
                              <tr>
                                <th>Plan</th>
                                <th>Rental (₹)</th>
                                <th>Security deposit (₹)</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td>
                                  <strong>Daily</strong>
                                  <small>Per day</small>
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editPrice === 0 ? '' : String(editPrice)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        const next = digits ? Number(digits) : 0
                                        setEditPrice(next)
                                        if (next > 0) {
                                          setEditThreeDayPrice(Math.round((next * 2.5) / 10) * 10)
                                          setEditWeeklyPrice(Math.round((next * 3.5) / 10) * 10)
                                          setEditMonthlyPrice(Math.round((next * 9) / 10) * 10)
                                        }
                                      }}
                                      placeholder="0"
                                      aria-label="Daily rental price"
                                    />
                                  </div>
                                  {editPrice !== editRec.recommendedDaily && (
                                    <small className="rec-hint">Recommended: {formatINR(editRec.recommendedDaily)}</small>
                                  )}
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editDeposit === 0 ? '' : String(editDeposit)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditDeposit(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="Daily security deposit"
                                    />
                                  </div>
                                  {editDeposit !== editRec.recommendedDeposit && (
                                    <small className="rec-hint">Recommended: {formatINR(editRec.recommendedDeposit)}</small>
                                  )}
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <strong>3-day</strong>
                                  <small>Long weekend</small>
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editThreeDayPrice === 0 ? '' : String(editThreeDayPrice)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditThreeDayPrice(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="3-day rental price"
                                    />
                                  </div>
                                  {editThreeDayPrice !== recThreeDay && (
                                    <small className="rec-hint">Recommended: {formatINR(recThreeDay)}</small>
                                  )}
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editThreeDayDeposit === 0 ? '' : String(editThreeDayDeposit)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditThreeDayDeposit(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="3-day security deposit"
                                    />
                                  </div>
                                  {editThreeDayDeposit !== editRec.recommendedDeposit && (
                                    <small className="rec-hint">Recommended: {formatINR(editRec.recommendedDeposit)}</small>
                                  )}
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <strong>Weekly</strong>
                                  <small>7 days</small>
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editWeeklyPrice === 0 ? '' : String(editWeeklyPrice)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditWeeklyPrice(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="Weekly rental price"
                                    />
                                  </div>
                                  {editWeeklyPrice !== editRec.weeklyRate && (
                                    <small className="rec-hint">Recommended: {formatINR(editRec.weeklyRate)}</small>
                                  )}
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editWeeklyDeposit === 0 ? '' : String(editWeeklyDeposit)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditWeeklyDeposit(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="Weekly security deposit"
                                    />
                                  </div>
                                  {editWeeklyDeposit !== recWeeklyDep && (
                                    <small className="rec-hint">Recommended: {formatINR(recWeeklyDep)}</small>
                                  )}
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <strong>Monthly</strong>
                                  <small>30 days</small>
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editMonthlyPrice === 0 ? '' : String(editMonthlyPrice)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditMonthlyPrice(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="Monthly rental price"
                                    />
                                  </div>
                                  {editMonthlyPrice !== editRec.monthlyRate && (
                                    <small className="rec-hint">Recommended: {formatINR(editRec.monthlyRate)}</small>
                                  )}
                                </td>
                                <td>
                                  <div className="table-price-input">
                                    <span>₹</span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={editMonthlyDeposit === 0 ? '' : String(editMonthlyDeposit)}
                                      onChange={(event) => {
                                        const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                        setEditMonthlyDeposit(digits ? Number(digits) : 0)
                                      }}
                                      placeholder="0"
                                      aria-label="Monthly security deposit"
                                    />
                                  </div>
                                  {editMonthlyDeposit !== recMonthlyDep && (
                                    <small className="rec-hint">Recommended: {formatINR(recMonthlyDep)}</small>
                                  )}
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          {editPrice > Math.round(editRec.recommendedDaily * 1.25) && (
                            <p className="price-nudge">
                              <Info size={14} /> Items priced near <strong>{formatINR(editRec.recommendedDaily)}/day</strong> get rented 2× faster.
                            </p>
                          )}
                        </div>

                        <div className="earnings-delight-banner">
                          <span className="earnings-delight-icon" aria-hidden="true">
                            <Sparkles size={20} />
                          </span>
                          <div className="earnings-delight-copy">
                            <span className="earnings-delight-kicker">This listing&apos;s earning potential (after 10% fee)</span>
                            <strong>This listing could earn up to {formatINR(Math.round(editMonthlyPrice * 0.9))}/month</strong>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="form-group-label">Availability dates</div>
                    <div className="form-grid">
                      <label className="field">
                        <span>Available from</span>
                        <input
                          type="date"
                          min={todayIso}
                          value={editAvailableFrom}
                          onChange={(event) => {
                            const next = event.target.value
                            setEditAvailableFrom(next)
                            if (editAvailableTo && next && editAvailableTo < next) setEditAvailableTo(next)
                          }}
                        />
                      </label>
                      <label className="field">
                        <span>Available until (optional)</span>
                        <input
                          type="date"
                          min={editAvailableFrom || todayIso}
                          value={editAvailableTo}
                          onChange={(event) => setEditAvailableTo(event.target.value)}
                        />
                      </label>
                    </div>

                    {editError && (
                      <div className="lender-conflict-alert" role="alert" style={{ marginTop: 14 }}>
                        <div>
                          <strong>{editError.contactAdmin ? 'Overlaps with paid booking' : 'Could not save'}</strong>
                          <p>{editError.message}</p>
                        </div>
                        {editError.contactAdmin && (
                          <a
                            href={whatsappLink(
                              `Hi Vinod! I want to update availability on my listing "${editingListing.title}" (${formatIndianMobile(accountUser.phone)}) which overlaps with a paid booking.`,
                              SUPPORT_WHATSAPP_NUMBER,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="button button-whatsapp"
                            style={{ padding: '8px 14px', fontSize: 13 }}
                          >
                            <MessageCircle size={15} /> Contact Admin on WhatsApp
                          </a>
                        )}
                      </div>
                    )}

                    <div className="edit-listing-actions">
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => setEditStep(1)}
                        disabled={editSaving}
                      >
                        <ArrowLeft size={16} /> Back
                      </button>
                      <button type="submit" className="button button-primary" disabled={editSaving}>
                        {editSaving ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            </div>
          </div>
        )
      })()}

      <div className="container">
        {accountInfoCard}
      </div>
      {howItWorksModal}
    </main>
  )
}
