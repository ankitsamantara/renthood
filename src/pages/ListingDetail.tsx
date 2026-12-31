import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  ChevronRight,
  Clock3,
  Heart,
  Info,
  MapPin,
  MessageCircle,
  PackageCheck,
  Share2,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react'
import { CheckoutModal } from '../components/CheckoutModal'
import { ListingCard } from '../components/ListingCard'
import { PaymentTrustSeal } from '../components/PaymentTrustSeal'
import { useApp } from '../store'
import { trackEvent } from '../analytics'
import {
  categoryBySlug,
  cn,
  defaultDates,
  distanceKmBetween,
  formatINR,
  googleMapsEmbedUrl,
  googleMapsLink,
  isValidDateRange,
  quoteFor,
  societyBySlug,
  toISODate,
} from '../lib'

const reviews = [
  {
    name: 'Shruti',
    initials: 'SG',
    date: '2 weeks ago',
    text: 'Exactly as described and spotless. The handover took two minutes and the lender was so helpful with a quick demo.',
  },
  {
    name: 'Neil',
    initials: 'NM',
    date: '1 month ago',
    text: 'Super easy pickup and return. Much better than buying something I would use once. Would borrow from here again.',
  },
]

function nextWeekend() {
  const date = new Date()
  const day = date.getDay()
  const daysUntilSaturday = (6 - day + 7) % 7
  const saturday = new Date(date)
  saturday.setDate(date.getDate() + daysUntilSaturday)
  const sunday = new Date(saturday)
  sunday.setDate(saturday.getDate() + 1)
  return { start: toISODate(saturday), end: toISODate(sunday) }
}

export function ListingDetail() {
  const { id } = useParams()
  const {
    getListing,
    listings,
    wishlist,
    toggleWishlist,
    activeSociety,
    userLocation,
    nearbySocieties,
    exchangeRadiusKm,
    setSociety,
    notify,
  } = useApp()
  const listing = id ? getListing(id) : undefined
  const [dates, setDates] = useState(defaultDates)
  const [durationPreset, setDurationPreset] = useState<'3days' | 'weekend' | 'week' | 'custom'>('3days')
  const [rentSheetOpen, setRentSheetOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [today] = useState(() => toISODate(new Date()))

  useEffect(() => {
    window.scrollTo({ top: 0 })
    if (listing) {
      trackEvent('listing_viewed', {
        listingId: listing.id,
        societyId: listing.societyId,
        category: listing.category,
        pricePerDay: listing.pricePerDay,
        deposit: listing.deposit,
      })
    }
  }, [id, listing])

  const validDates = isValidDateRange(dates.start, dates.end)
  const quote = useMemo(
    () => (listing ? quoteFor(listing, dates.start, dates.end) : null),
    [listing, dates],
  )

  if (!listing) {
    return (
      <main className="page-shell not-found">
        <div className="container">
          <span className="eyebrow">404</span>
          <h1>That item isn't here anymore.</h1>
          <p>It may have been unlisted. There are plenty more nearby.</p>
          <Link to="/browse" className="button button-primary">Browse rentals</Link>
        </div>
      </main>
    )
  }

  const category = categoryBySlug[listing.category]
  const listingSociety = societyBySlug[listing.societyId] ?? activeSociety
  const distanceKm = distanceKmBetween(userLocation, listingSociety)
  const isWithinRadius = distanceKm <= exchangeRadiusKm || nearbySocieties.some((society) => society.slug === listing.societyId)
  const saved = wishlist.includes(listing.id)
  const similar = listings
    .filter((item) => item.category === listing.category && item.id !== listing.id)
    .slice(0, 3)

  const reviewCount = Math.max(0, Math.floor(listing.reviewCount || 0))
  const visibleReviews = reviews.slice(0, Math.min(reviewCount, reviews.length))
  const fiveStarCount =
    reviewCount > 0
      ? Math.max(0, Math.min(reviewCount, Math.round(reviewCount * Math.max(0, Math.min(1, listing.rating - 4)))))
      : 0
  const fourStarCount = Math.max(0, reviewCount - fiveStarCount)
  const starBreakdown = [5, 4, 3, 2, 1].map((star) => {
    const count = star === 5 ? fiveStarCount : star === 4 ? fourStarCount : 0
    const pct = reviewCount > 0 ? Math.round((count / reviewCount) * 100) : 0
    return { star, count, pct }
  })

  function updateDate(field: 'start' | 'end', value: string) {
    setDurationPreset('custom')
    setDates((current) => {
      if (field === 'start' && value > current.end) {
        return { start: value, end: value }
      }
      return { ...current, [field]: value }
    })
  }

  function selectPreset(preset: '3days' | 'weekend' | 'week') {
    setDurationPreset(preset)
    if (preset === '3days') {
      setDates(defaultDates())
    } else if (preset === 'weekend') {
      setDates(nextWeekend())
    } else {
      const startDate = new Date()
      setDates({
        start: toISODate(startDate),
        end: toISODate(new Date(startDate.getTime() + 6 * 86_400_000)),
      })
    }
  }

  function openCheckout() {
    if (!listing || !validDates) return
    trackEvent('checkout_opened', {
      listingId: listing.id,
      societyId: listing.societyId,
      category: listing.category,
      total: quote?.total ?? listing.pricePerDay,
    })
    setRentSheetOpen(false)
    setCheckoutOpen(true)
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      notify('Listing link copied to clipboard', 'info')
    } catch {
      notify('Copy this page link to share it', 'info')
    }
  }

  return (
    <main id="main" className="page-shell listing-page">
      <div className="container">
        <div className="detail-breadcrumb">
          <Link to="/browse" className="back-link"><ArrowLeft size={15} /> All rentals</Link>
          <span>/</span>
          <Link to={`/browse?category=${listing.category}`}>{category.name}</Link>
          <span>/</span>
          <span>{listing.title}</span>
        </div>

        <div className="detail-head">
          <div>
            <span className="eyebrow">{category.name}</span>
            <h1>{listing.title}</h1>
            <div className="detail-meta">
              <span className="rating-inline">
                <Star size={14} fill="currentColor" />{' '}
                {reviewCount > 0 ? (
                  <>
                    {listing.rating.toFixed(1)}
                    <em>({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})</em>
                  </>
                ) : (
                  <em>New listing</em>
                )}
              </span>
              <span>
                <MapPin size={14} /> {listingSociety.name} · {listing.location}
                {distanceKm > 0 ? ` · ${distanceKm} km away` : ' · Your society'}
              </span>
              <span><BadgeCheck size={14} /> {listing.condition}</span>
            </div>
          </div>
          <div className="detail-head-actions">
            <button type="button" className="round-action" onClick={share} aria-label="Share listing">
              <Share2 size={17} />
            </button>
            <button
              type="button"
              className={cn('round-action', saved && 'is-saved')}
              onClick={() => toggleWishlist(listing.id)}
              aria-label={saved ? 'Remove from saved' : 'Save listing'}
              aria-pressed={saved}
            >
              <Heart size={17} fill={saved ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        <div className="detail-layout">
          <div className="detail-main">
            <figure className="detail-image">
              <img src={listing.image} alt={listing.title} />
              {listing.badge && <figcaption>{listing.badge}</figcaption>}
              <span className="detail-image-note"><BadgeCheck size={13} /> Renthood verified</span>
            </figure>

            <div className="detail-highlights">
              <div><span>Condition</span><strong>{listing.condition}</strong></div>
              <div><span>Best for</span><strong>{listing.useCase}</strong></div>
              <div><span>Included</span><strong>{listing.includes}</strong></div>
              <div><span>Pickup</span><strong>{listing.location}</strong></div>
            </div>

            <section className="detail-section">
              <h2>About this item</h2>
              <p>{listing.description}</p>
            </section>

            <section className="detail-section">
              <h2>Pickup & handover</h2>
              <div className="handover-card">
                <span className="handover-icon"><PackageCheck size={22} /></span>
                <div>
                  <strong>{listing.handover}</strong>
                  <p>
                    {listing.owner.name} usually replies in {listing.owner.responseTime.replace('~', '')}.
                    You'll get the exact address and phone number once your booking is confirmed.
                  </p>
                </div>
              </div>
              <div className="detail-info-grid">
                <div><Clock3 size={16} /><span><strong>Flexible pickup</strong>Coordinate a time that works after booking.</span></div>
                <div><ShieldCheck size={16} /><span><strong>Deposit protected</strong>{formatINR(listing.deposit)} held and refunded after return.</span></div>
                <div><Info size={16} /><span><strong>Return window</strong>Return by the last day of your booking.</span></div>
              </div>
              <div className="pickup-map-card">
                <div className="pickup-map-head">
                  <span>
                    <MapPin size={15} /> <strong>{listingSociety.name}</strong> · {listing.location}
                    {distanceKm > 0 ? ` (${distanceKm} km from ${activeSociety.name})` : ' (Your society)'}
                  </span>
                  <a
                    href={googleMapsLink(listingSociety, listing.location)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link"
                  >
                    Open in Google Maps
                  </a>
                </div>
                <iframe
                  title={`Map of ${listingSociety.name}`}
                  src={googleMapsEmbedUrl(listingSociety)}
                  className="pickup-map-frame"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </section>

            <section className="detail-section">
              <div className="section-head-row detail-review-head">
                <h2>Neighbour reviews</h2>
                {reviewCount > 0 && (
                  <span className="rating-inline">
                    <Star size={15} fill="currentColor" /> {listing.rating.toFixed(1)} · {reviewCount}{' '}
                    {reviewCount === 1 ? 'review' : 'reviews'}
                  </span>
                )}
              </div>
              {reviewCount === 0 ? (
                <div className="review-empty-card">
                  <Star size={18} />
                  <div>
                    <strong>No neighbour reviews yet</strong>
                    <p>Be the first in {listingSociety.name} to borrow this item and share a review.</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="review-summary">
                    <div className="review-score">
                      <strong>{listing.rating.toFixed(1)}</strong>
                      <div>
                        {Array.from({ length: 5 }).map((_, index) => (
                          <Star key={index} size={14} fill="currentColor" />
                        ))}
                      </div>
                      <span>
                        from {reviewCount} {reviewCount === 1 ? 'neighbour' : 'neighbours'}
                      </span>
                    </div>
                    <div className="review-bars">
                      {starBreakdown.map(({ star, count, pct }) => (
                        <div key={star}>
                          <span>{star}</span>
                          <div><i style={{ width: `${pct}%` }} /></div>
                          <em>{count}</em>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="review-list">
                    {visibleReviews.map((review) => (
                      <article key={review.name} className="review-card">
                        <span className="avatar avatar-small">{review.initials}</span>
                        <div>
                          <div className="review-card-head">
                            <strong>{review.name}</strong>
                            <span>{review.date}</span>
                          </div>
                          <div className="review-stars">
                            {Array.from({ length: 5 }).map((_, index) => (
                              <Star key={index} size={11} fill="currentColor" />
                            ))}
                          </div>
                          <p>{review.text}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="owner-card">
              <span className="avatar avatar-large">{listing.owner.initials}</span>
              <div className="owner-card-main">
                <span>Lent by</span>
                <h3>{listing.owner.name}</h3>
                <p>
                  {listing.owner.superhost ? 'Top lender · ' : ''}
                  Lending since {listing.owner.since} · Replies {listing.owner.responseTime}
                </p>
                <div className="owner-badges">
                  <span><BadgeCheck size={13} /> ID verified</span>
                  <span><Star size={13} /> {listing.rating.toFixed(1)} lender rating</span>
                  <span><MessageCircle size={13} /> WhatsApp handover</span>
                </div>
              </div>
            </section>
          </div>

          <aside className="booking-column">
            <div className="booking-card">
              <div className="booking-price">
                <div>
                  {listing.listingType === 'donate' || listing.pricePerDay === 0 ? (
                    <>
                      <strong>Free</strong>
                      <span>donation</span>
                    </>
                  ) : (
                    <>
                      <strong>{formatINR(listing.pricePerDay)}</strong>
                      <span>/ day</span>
                    </>
                  )}
                </div>
                <span className="rating-inline"><Star size={13} fill="currentColor" /> {listing.rating.toFixed(1)}</span>
              </div>
              <p className="booking-deposit">
                {listing.listingType === 'donate' || listing.pricePerDay === 0
                  ? '₹0 — Admin-validated free giveaway'
                  : `+ ${formatINR(listing.deposit)} refundable deposit`}
              </p>

              <div className="date-fields">
                <label>
                  <span>Pickup</span>
                  <input
                    type="date"
                    min={today}
                    value={dates.start}
                    onChange={(event) => updateDate('start', event.target.value)}
                  />
                </label>
                <label>
                  <span>Return</span>
                  <input
                    type="date"
                    min={dates.start || today}
                    value={dates.end}
                    onChange={(event) => updateDate('end', event.target.value)}
                  />
                </label>
              </div>

              <div className="quick-dates">
                <button
                  type="button"
                  className={cn(durationPreset === '3days' && 'active')}
                  onClick={() => selectPreset('3days')}
                >
                  3 days
                </button>
                <button
                  type="button"
                  className={cn(durationPreset === 'weekend' && 'active')}
                  onClick={() => selectPreset('weekend')}
                >
                  This weekend
                </button>
                <button
                  type="button"
                  className={cn(durationPreset === 'week' && 'active')}
                  onClick={() => selectPreset('week')}
                >
                  1 week
                </button>
              </div>

              {!validDates && (
                <p className="date-error"><Info size={14} /> Choose a return date on or after pickup.</p>
              )}

              {quote && validDates && (
                <div className="booking-quote">
                  <div>
                    <span>{formatINR(listing.pricePerDay)} × {quote.days} {quote.days === 1 ? 'day' : 'days'}</span>
                    <strong>{formatINR(quote.subtotal)}</strong>
                  </div>
                  <div><span>Service fee</span><strong>{formatINR(quote.serviceFee)}</strong></div>
                  <div><span>Refundable deposit</span><strong>{formatINR(quote.deposit)}</strong></div>
                  <div className="booking-total"><span>Total</span><strong>{formatINR(quote.total)}</strong></div>
                </div>
              )}

              {isWithinRadius ? (
                <button
                  type="button"
                  className="button button-primary booking-cta"
                  disabled={!validDates}
                  onClick={openCheckout}
                >
                  Rent & pay <ArrowRight size={17} />
                </button>
              ) : (
                <button
                  type="button"
                  className="button button-primary booking-cta"
                  onClick={() => setSociety(listing.societyId)}
                >
                  Switch to {listingSociety.name} to book <ArrowRight size={17} />
                </button>
              )}

              {!isWithinRadius && (
                <p className="booking-note">
                  <Info size={13} /> Exchanges are only allowed within {exchangeRadiusKm} km ({distanceKm} km away). Switch society above to book.
                </p>
              )}
              <p className="booking-cancel">
                <CalendarDays size={15} /> Free cancellation up to 1 day before renting (upto 23:59 hrs)
              </p>
            </div>

            <PaymentTrustSeal />
          </aside>
        </div>

        {similar.length > 0 && (
          <section className="detail-similar">
            <div className="section-head section-head-row">
              <div>
                <span className="eyebrow">Keep looking</span>
                <h2>More in {category.name}.</h2>
              </div>
              <Link to={`/browse?category=${listing.category}`} className="text-link">
                View all <ChevronRight size={15} />
              </Link>
            </div>
            <div className="listing-grid similar-grid">
              {similar.map((item) => <ListingCard key={item.id} listing={item} />)}
            </div>
          </section>
        )}
      </div>

      {/* Sticky bottom Rent & Pay bar (mobile & tablet) */}
      <div className="sticky-rent-bar" role="region" aria-label="Rent and pay">
        <button
          type="button"
          className="sticky-rent-price"
          onClick={() => setRentSheetOpen(true)}
        >
          <span className="sticky-rent-rate">
            {listing.listingType === 'donate' || listing.pricePerDay === 0 ? (
              <>
                <strong>Free</strong>
                <span>donation</span>
              </>
            ) : (
              <>
                <strong>{formatINR(listing.pricePerDay)}</strong>
                <span>/day</span>
              </>
            )}
          </span>
          <span className="sticky-rent-summary">
            {quote && validDates
              ? `${quote.days} ${quote.days === 1 ? 'day' : 'days'} · Total ${formatINR(quote.total)}`
              : 'Select rental dates'}
          </span>
        </button>

        {isWithinRadius ? (
          <button
            type="button"
            className="button button-primary sticky-rent-cta"
            onClick={() => setRentSheetOpen(true)}
          >
            Rent &amp; pay <ArrowRight size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="button button-primary sticky-rent-cta"
            onClick={() => setSociety(listing.societyId)}
          >
            Switch society <ArrowRight size={16} />
          </button>
        )}
      </div>

      {/* Slide-up duration & confirmation sheet */}
      {rentSheetOpen && (
        <div
          className="checkout-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rent-sheet-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setRentSheetOpen(false)
          }}
        >
          <div className="edit-listing-modal rent-duration-sheet">
            <div className="rent-sheet-handle" aria-hidden="true" />
            <div className="rent-sheet-header">
              <div>
                <h3 id="rent-sheet-title">{listing.title}</h3>
                <p>
                  {listingSociety.name} · {listing.location} · Lent by {listing.owner.name}
                </p>
              </div>
              <button
                type="button"
                className="rent-sheet-close"
                aria-label="Close rental options"
                onClick={() => setRentSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="rent-sheet-presets" role="group" aria-label="Rental duration presets">
              <button
                type="button"
                className={cn(durationPreset === '3days' && 'active')}
                onClick={() => selectPreset('3days')}
              >
                3 days
              </button>
              <button
                type="button"
                className={cn(durationPreset === 'weekend' && 'active')}
                onClick={() => selectPreset('weekend')}
              >
                This weekend
              </button>
              <button
                type="button"
                className={cn(durationPreset === 'week' && 'active')}
                onClick={() => selectPreset('week')}
              >
                1 week
              </button>
            </div>

            <div className="rent-sheet-dates">
              <label className="rent-sheet-date-box">
                <span className="rent-sheet-date-label">
                  <span>PICKUP</span>
                  <CalendarDays size={14} aria-hidden="true" />
                </span>
                <input
                  type="date"
                  min={today}
                  value={dates.start}
                  onChange={(event) => updateDate('start', event.target.value)}
                />
              </label>
              <label className="rent-sheet-date-box">
                <span className="rent-sheet-date-label">
                  <span>RETURN</span>
                  <CalendarDays size={14} aria-hidden="true" />
                </span>
                <input
                  type="date"
                  min={dates.start || today}
                  value={dates.end}
                  onChange={(event) => updateDate('end', event.target.value)}
                />
              </label>
            </div>

            {!validDates && (
              <p className="date-error"><Info size={14} /> Choose a return date on or after pickup.</p>
            )}

            {quote && validDates && (
              <div className="rent-sheet-quote-card">
                <div>
                  <span>{formatINR(listing.pricePerDay)} × {quote.days} {quote.days === 1 ? 'day' : 'days'}</span>
                  <strong>{formatINR(quote.subtotal)}</strong>
                </div>
                <div><span>Service fee</span><strong>{formatINR(quote.serviceFee)}</strong></div>
                <div><span>Refundable deposit</span><strong>{formatINR(quote.deposit)}</strong></div>
                <div className="rent-sheet-quote-total">
                  <span>Total</span>
                  <strong>{formatINR(quote.total)}</strong>
                </div>
              </div>
            )}

            <div className="rent-sheet-trust">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>RentHood Verified Payment Protection · 100% Deposit Refund</span>
            </div>

            <button
              type="button"
              className="button button-primary rent-sheet-cta"
              disabled={!validDates}
              onClick={openCheckout}
            >
              Confirm &amp; pay {quote && validDates ? formatINR(quote.total) : ''} <ArrowRight size={17} />
            </button>

            <p className="rent-sheet-cancel">
              Free cancellation up to 1 day before renting (upto 23:59 hrs)
            </p>
          </div>
        </div>
      )}

      {checkoutOpen && (
        <CheckoutModal
          listing={listing}
          start={dates.start}
          end={dates.end}
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </main>
  )
}
