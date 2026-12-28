import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Check,
  ChevronRight,
  CreditCard,
  Download,
  LoaderCircle,
  Lock,
  MessageCircle,
  Phone,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react'
import type { Booking, Listing, OrderResponse } from '../types'
import {
  bookingWhatsappLink,
  formatDate,
  formatDateRange,
  formatINR,
  isValidIndianMobile,
  newId,
  normalizeIndianMobile,
  quoteFor,
  shortOrderId,
  toISODate,
} from '../lib'
import { useApp } from '../store'
import { trackEvent } from '../analytics'
import { PaymentTrustSeal } from './PaymentTrustSeal'

interface CashfreeCheckout {
  checkout(options: { paymentSessionId: string; redirectTarget: '_self' | '_blank' }): Promise<void>
}

declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeCheckout
  }
}

function loadCashfreeSdk() {
  return new Promise<void>((resolve, reject) => {
    if (window.Cashfree) {
      resolve()
      return
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-cashfree-sdk]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Cashfree SDK failed to load')), {
        once: true,
      })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
    script.async = true
    script.dataset.cashfreeSdk = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Cashfree SDK failed to load'))
    document.head.appendChild(script)
  })
}

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function makeIcsFile(listing: Listing, start: string, end: string, societyName: string) {
  const stamp = (value: string) => value.replaceAll('-', '')
  const endDate = new Date(`${end}T23:59:00`)
  endDate.setDate(endDate.getDate() + 1)
  const endStamp = toISODate(endDate).replaceAll('-', '')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RentHood//Rental booking//EN',
    'BEGIN:VEVENT',
    `UID:${listing.id}-${start}@renthood.in`,
    `DTSTAMP:${stamp(toISODate(new Date()))}T090000Z`,
    `DTSTART;VALUE=DATE:${stamp(start)}`,
    `DTEND;VALUE=DATE:${endStamp}`,
    `SUMMARY:RentHood pickup — ${listing.title}`,
    `LOCATION:${listing.location}, ${societyName}`,
    `DESCRIPTION:Pickup from ${listing.owner.name}. ${listing.handover}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
}

interface CheckoutModalProps {
  listing: Listing
  start: string
  end: string
  onClose: () => void
}

export function CheckoutModal({ listing, start, end, onClose }: CheckoutModalProps) {
  const { addBooking, accountUser, loginWithPhone, activeSociety, config } = useApp()
  const navigate = useNavigate()
  const quote = useMemo(() => quoteFor(listing, start, end), [listing, start, end])
  const [stage, setStage] = useState<'details' | 'payment' | 'processing' | 'success' | 'error'>(
    'details',
  )
  const [name, setName] = useState(accountUser?.name || '')
  const [email, setEmail] = useState(accountUser?.email || '')
  const [phone, setPhone] = useState(accountUser?.phone || '')
  const [tower, setTower] = useState<string>(activeSociety.towers[0] || 'Tower A')
  const [flat, setFlat] = useState(accountUser?.flat || '')
  const [agreed, setAgreed] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const [offlineDemo, setOfflineDemo] = useState(false)
  const [usedFallback, setUsedFallback] = useState(false)
  const [order, setOrder] = useState<OrderResponse | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card'>('upi')
  const [upiCopied, setUpiCopied] = useState(false)

  const phoneValid = isValidIndianMobile(phone)
  const emailValid = email.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  const formValid =
    name.trim().length > 1 &&
    emailValid &&
    phoneValid &&
    flat.trim().length >= 1 &&
    agreed

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !paying && !submitting) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose, paying, submitting])

  async function launchCashfree(data: OrderResponse) {
    setStage('processing')
    try {
      await loadCashfreeSdk()
      if (!window.Cashfree) throw new Error('Cashfree checkout is unavailable')
      const cashfree = window.Cashfree({ mode: data.environment ?? 'sandbox' })
      await cashfree.checkout({
        paymentSessionId: data.paymentSessionId ?? '',
        redirectTarget: '_self',
      })
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message}. You can retry, or use the sandbox demo below.`
          : 'Cashfree checkout could not be started.',
      )
      setStage('error')
    }
  }

  async function createOrder(event: FormEvent) {
    event.preventDefault()
    if (!formValid || submitting) return
    setSubmitting(true)
    setError('')

    let apiResponded = false
    try {
      const response = await fetch('/api/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listing.id,
          societyId: activeSociety.slug,
          start,
          end,
          customer: {
            name: name.trim(),
            email: email.trim(),
            phone: phone.replace(/\D/g, ''),
            tower,
            flat: flat.trim(),
          },
        }),
      })
      const contentType = response.headers.get('content-type') || ''
      if (!contentType.includes('application/json')) throw new Error('API unavailable')
      apiResponded = true
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(payload.error || 'Could not create the booking')
      }
      const data = (await response.json()) as OrderResponse
      setOrder(data)
      if (data.mode === 'cashfree') {
        await launchCashfree(data)
      } else {
        setStage('payment')
      }
    } catch (err) {
      if (apiResponded) {
        setError(err instanceof Error ? err.message : 'Could not create the booking.')
        return
      }
      // Static-only host fallback when no API server is running.
      const localOrder: OrderResponse = {
        mode: 'handover',
        orderId: newId('local'),
        amount: quote.total,
        quote,
      }
      setOrder(localOrder)
      setOfflineDemo(true)
      setStage('payment')
    } finally {
      setSubmitting(false)
    }
  }

  async function payDemo() {
    if (paying) return
    setPaying(true)
    setError('')

    let confirmedBooking: Booking | null = null
    if (order && !order.orderId.startsWith('local-')) {
      try {
        const response = await fetch('/api/confirm-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.orderId,
            fallbackToHandover: usedFallback || order.mode === 'cashfree',
          }),
        })
        const data = (await response.json().catch(() => ({}))) as {
          booking?: Booking
          error?: string
        }
        if (!response.ok) {
          setError(data.error || 'Could not confirm this booking. Please try again.')
          setPaying(false)
          return
        }
        confirmedBooking = data.booking ?? null
      } catch {
        setError('Network error while confirming booking. Please try again.')
        setPaying(false)
        return
      }
    } else {
      await wait(600)
    }

    const newBooking: Booking = confirmedBooking ?? {
      id: newId('booking'),
      orderId: order?.orderId ?? newId('handover'),
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.image,
      start,
      end,
      days: quote.days,
      subtotal: quote.subtotal,
      serviceFee: quote.serviceFee,
      deposit: quote.deposit,
      total: quote.total,
      customer: {
        name: name.trim(),
        email: email.trim(),
        phone: phone.replace(/\D/g, ''),
        tower,
        flat: flat.trim(),
      },
      createdAt: new Date().toISOString(),
      status: 'confirmed',
      mode: order?.mode ?? 'handover',
    }

    addBooking(newBooking)
    if (!accountUser && newBooking.customer?.phone) {
      loginWithPhone({
        name: newBooking.customer.name || 'Resident',
        phone: newBooking.customer.phone,
        email: newBooking.customer.email || undefined,
        flat: newBooking.customer.flat ? `${newBooking.customer.tower || tower}, Flat ${newBooking.customer.flat}` : undefined,
      })
    }
    trackEvent('booking_confirmed', {
      listingId: listing.id,
      societyId: activeSociety.slug,
      mode: newBooking.mode,
      total: newBooking.total,
      days: newBooking.days,
    })
    setBooking(newBooking)
    setPaying(false)
    onClose()
    navigate(`/dashboard?tab=bookings&booked=${encodeURIComponent(newBooking.orderId)}`)
  }

  function retry() {
    setError('')
    setStage('details')
  }

  const content = (
    <div className="checkout-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !paying && !submitting) onClose()
    }}>
      <div className="checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <button
          type="button"
          className="checkout-close"
          onClick={onClose}
          disabled={paying || submitting}
          aria-label="Close checkout"
        >
          <X size={20} />
        </button>

        {stage === 'success' && booking ? (
          <SuccessPanel
            listing={listing}
            booking={booking}
            start={start}
            end={end}
            societyName={activeSociety.name}
            onClose={onClose}
          />
        ) : (
          <div className="checkout-grid">
            <div className="checkout-main">
              <div className="checkout-brandbar">
                <span className="checkout-secure"><Lock size={13} /> {activeSociety.name} Booking</span>
                <span className="checkout-powered">
                  {config.paymentMode === 'cashfree' ? (
                    <>Payments by <strong>cashfree</strong></>
                  ) : (
                    <>Pay at handover · <strong>UPI / Cash</strong></>
                  )}
                </span>
              </div>

              {stage === 'details' && (
                <>
                  <h2 id="checkout-title">Review your rental</h2>
                  <p className="checkout-lede">
                    You're booking with a real neighbour. Pickup details unlock after payment.
                  </p>

                  <div className="checkout-item">
                    <img src={listing.image} alt="" />
                    <div>
                      <span>{listing.condition} · {listing.location}</span>
                      <h3>{listing.title}</h3>
                      <p><CalendarDays size={14} /> {formatDateRange(start, end)} · {quote.days} {quote.days === 1 ? 'day' : 'days'}</p>
                    </div>
                  </div>

                  <form onSubmit={createOrder} className="checkout-form">
                    <h3 className="form-section-title">Your details</h3>
                    <div className="form-grid">
                      <label className="field">
                        <span>Full name</span>
                        <input
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          autoComplete="name"
                          placeholder="Your name"
                        />
                      </label>
                      <label className="field">
                        <span>Phone number (10 digits)</span>
                        <div className="phone-field">
                          <span>+91</span>
                          <input
                            value={phone}
                            onChange={(event) => setPhone(normalizeIndianMobile(event.target.value))}
                            autoComplete="tel"
                            inputMode="numeric"
                            pattern="[6-9][0-9]{9}"
                            maxLength={10}
                            placeholder="9876543210"
                          />
                        </div>
                        {phone.length > 0 && !phoneValid && (
                          <small style={{ color: '#c43e2f' }}>
                            Enter a valid 10-digit Indian mobile number (starts with 6–9)
                          </small>
                        )}
                      </label>
                      <label className="field">
                        <span>Tower / Block ({activeSociety.name})</span>
                        <select value={tower} onChange={(event) => setTower(event.target.value)}>
                          {activeSociety.towers.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Flat number</span>
                        <input
                          value={flat}
                          onChange={(event) => setFlat(event.target.value)}
                          placeholder="e.g. 1204"
                          maxLength={16}
                        />
                      </label>
                      <label className="field field-full">
                        <span>Email for the receipt (optional)</span>
                        <input
                          type="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                          autoComplete="email"
                          placeholder="you@example.com"
                        />
                      </label>
                    </div>

                    {error && <p className="form-error" role="alert">{error}</p>}

                    <label className="agreement">
                      <input
                        type="checkbox"
                        checked={agreed}
                        onChange={(event) => setAgreed(event.target.checked)}
                      />
                      <span className="fake-check"><Check size={12} /></span>
                      <span>
                        I'll return the item by <strong>{formatDate(end, { day: 'numeric', month: 'short' })}</strong> and
                        accept the rental and deposit terms.
                      </span>
                    </label>

                    <div className="checkout-policy">
                      <span><ShieldCheck size={15} /> Deposit refunded after return</span>
                      <span><MessageCircle size={15} /> Handover support on WhatsApp</span>
                    </div>

                    <button
                      type="submit"
                      className="button button-primary checkout-pay-button"
                      disabled={!formValid || submitting}
                    >
                      {submitting ? (
                        <><LoaderCircle size={18} className="spin" /> Starting secure payment…</>
                      ) : (
                        <><Lock size={17} /> Continue to pay {formatINR(quote.total)}</>
                      )}
                    </button>
                    <p className="checkout-demo-note">
                      <Sparkles size={13} />
                      {offlineDemo
                        ? 'Offline mode — booking saved on this device.'
                        : config.paymentMode === 'cashfree'
                          ? 'Cashfree checkout will open in the next step.'
                          : config.upiId
                            ? 'Scan the UPI QR code or pay via UPI app in the next step.'
                            : `${activeSociety.name} — pay via UPI or cash when you pick up the item.`}
                    </p>
                  </form>
                </>
              )}

              {stage === 'payment' && (() => {
                const payableAmount = order?.amount ?? quote.total
                const orderRef = shortOrderId(order?.orderId ?? '')
                const upiUri = config.upiId
                  ? `upi://pay?pa=${encodeURIComponent(config.upiId)}&pn=${encodeURIComponent(config.upiPayeeName || 'RentHood')}&am=${encodeURIComponent(String(payableAmount))}&cu=INR&tn=${encodeURIComponent(`RentHood ${orderRef}`)}`
                  : ''
                const qrUrl = upiUri
                  ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=${encodeURIComponent(upiUri)}`
                  : ''

                return (
                  <div className="payment-panel">
                    <button type="button" className="back-link payment-back" onClick={() => setStage('details')}>
                      <ArrowLeft size={15} /> Back to details
                    </button>
                    <div className="payment-head">
                      <span className="cashfree-wordmark">{activeSociety.name}<span> rental</span></span>
                      <span className="sandbox-pill">{config.upiId ? 'Direct UPI' : 'Pay at pickup'}</span>
                    </div>

                    {config.upiId ? (
                      <>
                        <h2 id="checkout-title">Pay {formatINR(payableAmount)} via UPI</h2>
                        <p className="checkout-lede">
                          Scan the QR code with GPay, PhonePe, Paytm, or BHIM — or tap the UPI button below to pay directly.
                        </p>

                        <div className="upi-pay-box">
                          <div className="upi-qr-frame">
                            <img
                              src={qrUrl}
                              alt={`UPI QR code to pay ${formatINR(payableAmount)} to ${config.upiId}`}
                              width={184}
                              height={184}
                            />
                          </div>
                          <div className="upi-pay-details">
                            <span className="upi-payee-label">Pay to {config.upiPayeeName || 'RentHood'}</span>
                            <div className="upi-id-row">
                              <code>{config.upiId}</code>
                              <button
                                type="button"
                                className="text-link"
                                style={{ fontSize: 12 }}
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(config.upiId || '')
                                    setUpiCopied(true)
                                    window.setTimeout(() => setUpiCopied(false), 2000)
                                  } catch {
                                    // Clipboard unavailable
                                  }
                                }}
                              >
                                {upiCopied ? 'Copied!' : 'Copy ID'}
                              </button>
                            </div>
                            <a
                              className="button button-outline upi-open-btn"
                              href={upiUri}
                              onClick={() =>
                                trackEvent('upi_app_clicked', {
                                  listingId: listing.id,
                                  societyId: activeSociety.slug,
                                  amount: payableAmount,
                                })
                              }
                            >
                              <Smartphone size={16} /> Pay {formatINR(payableAmount)} in UPI App
                            </a>
                            <small className="upi-note">
                              Includes {formatINR(quote.deposit)} refundable deposit · Order {orderRef}
                            </small>
                          </div>
                        </div>

                        {error && <p className="form-error" role="alert">{error}</p>}

                        <div className="payment-order-meta">
                          <span>Order <strong>{orderRef}</strong></span>
                          <span>{tower} · Flat {flat} · {formatDateRange(start, end)}</span>
                        </div>

                        <button
                          type="button"
                          className="button button-primary checkout-pay-button"
                          onClick={payDemo}
                          disabled={paying}
                        >
                          {paying ? (
                            <><LoaderCircle size={18} className="spin" /> Confirming booking…</>
                          ) : (
                            <><Check size={17} /> I&apos;ve paid {formatINR(payableAmount)} — Confirm booking</>
                          )}
                        </button>
                        <p className="checkout-demo-note">
                          <ShieldCheck size={13} /> Once confirmed, you&apos;ll be redirected to My Bookings to chat with the lender for pickup.
                        </p>
                      </>
                    ) : (
                      <>
                        <h2 id="checkout-title">Confirm your society booking</h2>
                        <p className="checkout-lede">
                          Total due at handover: <strong>{formatINR(payableAmount)}</strong> for{' '}
                          {listing.title}. Pay via UPI or cash when you meet in {listing.location}.
                        </p>

                        <div className="payment-methods">
                          <button
                            type="button"
                            className={paymentMethod === 'upi' ? 'active' : ''}
                            onClick={() => setPaymentMethod('upi')}
                          >
                            <Smartphone size={18} /> UPI at pickup
                          </button>
                          <button
                            type="button"
                            className={paymentMethod === 'card' ? 'active' : ''}
                            onClick={() => setPaymentMethod('card')}
                          >
                            <CreditCard size={18} /> Cash at pickup
                          </button>
                        </div>

                        {error && <p className="form-error" role="alert">{error}</p>}

                        <div className="payment-order-meta">
                          <span>Order <strong>{orderRef}</strong></span>
                          <span>{tower} · Flat {flat} · {formatDateRange(start, end)}</span>
                        </div>

                        <button
                          type="button"
                          className="button button-primary checkout-pay-button"
                          onClick={payDemo}
                          disabled={paying}
                        >
                          {paying ? (
                            <><LoaderCircle size={18} className="spin" /> Confirming booking…</>
                          ) : (
                            <><Check size={17} /> Confirm booking ({formatINR(payableAmount)} at pickup)</>
                          )}
                        </button>
                        <p className="checkout-demo-note">
                          <ShieldCheck size={13} /> No online charge now · dates will be reserved for you immediately
                        </p>
                      </>
                    )}
                  </div>
                )
              })()}

              {stage === 'processing' && (
                <div className="processing-panel">
                  <span className="processing-icon"><LoaderCircle size={30} className="spin" /></span>
                  <h2 id="checkout-title">Opening Cashfree…</h2>
                  <p>Hold tight while we connect you to the secure payment window.</p>
                  <button type="button" className="text-link" onClick={() => setStage('details')}>
                    Cancel and go back
                  </button>
                </div>
              )}

              {stage === 'error' && (
                <div className="processing-panel">
                  <span className="processing-icon processing-error"><X size={26} /></span>
                  <h2 id="checkout-title">Payment couldn't start</h2>
                  <p>{error}</p>
                  <div className="processing-actions">
                    <button type="button" className="button button-primary" onClick={retry}>
                      Try again
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => {
                        setError('')
                        setUsedFallback(true)
                        if (!order) {
                          setOrder({
                            mode: 'handover',
                            orderId: newId('local'),
                            amount: quote.total,
                            quote,
                          })
                          setOfflineDemo(true)
                        }
                        setStage('payment')
                      }}
                    >
                      Pay via UPI / Cash at pickup
                    </button>
                  </div>
                </div>
              )}
            </div>

            <aside className="checkout-summary">
              <h3>Price details</h3>
              <div className="summary-row">
                <span>{formatINR(listing.pricePerDay)} × {quote.days} {quote.days === 1 ? 'day' : 'days'}</span>
                <strong>{formatINR(quote.subtotal)}</strong>
              </div>
              <div className="summary-row">
                <span>Service fee</span>
                <strong>{formatINR(quote.serviceFee)}</strong>
              </div>
              <div className="summary-row summary-row-deposit">
                <span>
                  Refundable deposit
                  <small>Returned after the item is back</small>
                </span>
                <strong>{formatINR(quote.deposit)}</strong>
              </div>
              <div className="summary-divider" />
              <div className="summary-total">
                <span>Due now</span>
                <strong>{formatINR(quote.total)}</strong>
              </div>
              <p className="summary-refund">
                <ShieldCheck size={14} /> {formatINR(quote.deposit)} comes back to you.
              </p>

              <div className="summary-host">
                <span className="avatar avatar-small">{listing.owner.initials}</span>
                <div>
                  <span>Lent by</span>
                  <strong>{listing.owner.name}</strong>
                  {listing.owner.superhost && <em><BadgeCheck size={11} /> Top lender</em>}
                </div>
              </div>

              <div className="summary-handover">
                <span><CalendarDays size={14} /> Next step · Self-pickup</span>
                <p>
                  You will pick up the item directly from <strong>{listing.location}</strong>. Once payment is done, you can chat with {listing.owner.name.split(' ')[0]} directly on WhatsApp to coordinate pickup.
                </p>
              </div>

              <div className="payment-logos">
                <span>UPI</span>
                <span>VISA</span>
                <span>Mastercard</span>
                <span>RuPay</span>
              </div>
              <PaymentTrustSeal compact />
            </aside>
          </div>
        )}
      </div>
    </div>
  )

  return createPortal(content, document.body)
}

function SuccessPanel({
  listing,
  booking,
  start,
  end,
  societyName,
  onClose,
}: {
  listing: Listing
  booking: Booking
  start: string
  end: string
  societyName: string
  onClose: () => void
}) {
  return (
    <div className="success-panel">
      <div className="success-burst" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, index) => (
          <i key={index} />
        ))}
      </div>
      <span className="success-icon"><Check size={32} /></span>
      <span className="eyebrow">Booking confirmed</span>
      <h2 id="checkout-title">You're booked.<br /><em>Nice choice.</em></h2>
      <p className="success-copy">
        We've sent the receipt to your email. {listing.owner.name.split(' ')[0]} has
        been notified and pickup details are below.
      </p>

      <div className="success-receipt">
        <div className="success-item">
          <img src={listing.image} alt="" />
          <div>
            <strong>{listing.title}</strong>
            <span>{formatDateRange(start, end)} · {booking.days} {booking.days === 1 ? 'day' : 'days'}</span>
          </div>
          <span className="success-paid">Paid</span>
        </div>
        <div className="success-row"><span>Paid today</span><strong>{formatINR(booking.total)}</strong></div>
        <div className="success-row"><span>Refundable deposit</span><strong>{formatINR(booking.deposit)}</strong></div>
        <div className="success-row"><span>Order ID</span><strong className="mono">{booking.orderId.slice(-12).toUpperCase()}</strong></div>
      </div>

      <div className="pickup-card">
        <span className="pickup-icon"><BadgeCheck size={20} /></span>
        <div>
          <span>Pickup from</span>
          <strong>{listing.owner.name}</strong>
          <p>{listing.handover}</p>
          <small><Phone size={12} /> Number shared on WhatsApp after confirmation</small>
        </div>
      </div>

      <div className="success-actions">
        <a
          href={bookingWhatsappLink(
            listing,
            start,
            end,
            booking.customer.tower && booking.customer.flat
              ? `${booking.customer.tower}, Flat ${booking.customer.flat}`
              : undefined,
            societyName,
          )}
          target="_blank"
          rel="noreferrer"
          className="button button-whatsapp"
        >
          <MessageCircle size={17} /> Chat with {listing.owner.name.split(' ')[0]} on WhatsApp for pickup
        </a>
        <a
          className="button button-outline"
          href={makeIcsFile(listing, start, end, societyName)}
          download="renthood-pickup.ics"
        >
          <Download size={16} /> Add to calendar
        </a>
      </div>

      <div className="success-links">
        <Link to="/dashboard" onClick={onClose}>View your bookings <ChevronRight size={14} /></Link>
        <button type="button" onClick={onClose}>Done</button>
      </div>
    </div>
  )
}
