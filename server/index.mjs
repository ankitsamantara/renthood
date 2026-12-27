import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {
  hasSupabase,
  persistListingImage,
  persistenceInfo,
  readDb,
  writeDb,
} from './persistence.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const seedListings = JSON.parse(fs.readFileSync(path.join(root, 'shared/listings.json'), 'utf8'))
const categories = JSON.parse(fs.readFileSync(path.join(root, 'shared/categories.json'), 'utf8'))
const societies = JSON.parse(fs.readFileSync(path.join(root, 'shared/societies.json'), 'utf8'))
const societyBySlug = Object.fromEntries(societies.map((society) => [society.slug, society]))
const DEFAULT_SOCIETY_ID = societies[0].slug
const categorySlugs = new Set(categories.map((category) => category.slug))
const distDir = path.join(root, 'dist')

const PORT = Number(process.env.PORT || 8787)
const CASHFREE_ENV = process.env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox'
const CASHFREE_BASE =
  CASHFREE_ENV === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg'
const hasCashfreeKeys = Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY)
const API_VERSION = process.env.CASHFREE_API_VERSION || '2023-08-01'
const SOCIETY_ACCESS_CODE = (process.env.SOCIETY_ACCESS_CODE || '').trim()
const EXCHANGE_RADIUS_KM = Math.max(0, Number(process.env.EXCHANGE_RADIUS_KM || 1))
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim()
const UPI_ID = (process.env.UPI_ID || '').trim()
const UPI_PAYEE_NAME = (process.env.UPI_PAYEE_NAME || 'RentHood').trim()
const CLARITY_PROJECT_ID = (process.env.CLARITY_PROJECT_ID || process.env.VITE_CLARITY_ID || '').trim()
const POSTHOG_KEY = (process.env.POSTHOG_KEY || process.env.VITE_POSTHOG_KEY || '').trim()
const POSTHOG_HOST = (process.env.POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com').trim()

const app = express()
app.disable('x-powered-by')
app.use(cors())
app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8')
    },
  }),
)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'SAMEORIGIN')
  next()
})

async function allListings() {
  const db = await readDb()
  return [...seedListings, ...db.listings]
}

function normalizeIndianMobile(raw) {
  const digits = cleanString(raw, 20).replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits
}

function isValidIndianMobile(raw) {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobile(raw))
}

function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function cleanString(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function round(value) {
  return Math.round(value)
}

function quoteFor(listing, start, end) {
  const startMs = Date.parse(`${start}T00:00:00Z`)
  const endMs = Date.parse(`${end}T00:00:00Z`)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null
  const days = Math.round((endMs - startMs) / 86_400_000) + 1
  if (days > 60) return null
  if (listing.listingType === 'donate' || listing.pricePerDay === 0) {
    return { days, subtotal: 0, serviceFee: 0, deposit: 0, total: 0 }
  }
  const subtotal = listing.pricePerDay * days
  const serviceFee = Math.max(19, round(subtotal * 0.06))
  const deposit = listing.deposit
  return {
    days,
    subtotal,
    serviceFee,
    deposit,
    total: subtotal + serviceFee + deposit,
  }
}

function isDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
}

function distanceKmBetween(a, b) {
  if (!a || !b) return Infinity
  if (a.slug === b.slug || (a.lat === b.lat && a.lng === b.lng)) return 0
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  const km = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  return Math.round(km * 10) / 10
}

function datesOverlap(startA, endA, startB, endB) {
  return startA <= endB && endA >= startB
}

function findConflictingBooking(bookings, listingId, start, end) {
  return bookings.find(
    (booking) =>
      booking.listingId === listingId &&
      booking.status !== 'cancelled' &&
      datesOverlap(booking.start, booking.end, start, end),
  )
}

function verifyCashfreeWebhookSignature(req) {
  const secret = process.env.CASHFREE_SECRET_KEY
  const signature = req.get('x-webhook-signature')
  const timestamp = req.get('x-webhook-timestamp')
  if (!secret || !signature || !timestamp || typeof req.rawBody !== 'string') return false
  const expected = crypto
    .createHmac('sha256', secret)
    .update(timestamp + req.rawBody)
    .digest('base64')
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function orderId() {
  return `rh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
}

function bookingId() {
  return `booking_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`
}

async function cashfreeRequest(endpoint, options = {}) {
  const response = await fetch(`${CASHFREE_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': API_VERSION,
      'x-client-id': process.env.CASHFREE_APP_ID,
      'x-client-secret': process.env.CASHFREE_SECRET_KEY,
      ...(options.headers || {}),
    },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message =
      data?.message || data?.error_description || `Cashfree returned ${response.status}`
    const error = new Error(message)
    error.status = response.status
    error.details = data
    throw error
  }
  return data
}

function appOrigin(req) {
  const reqOrigin = req.get('origin') || ''
  const reqHost = req.get('host') || ''
  const isLocalRequest =
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin) ||
    /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqHost)
  if (isLocalRequest) {
    return (reqOrigin || `${req.protocol}://${reqHost}`).replace(/\/$/, '')
  }
  return (
    process.env.PUBLIC_APP_URL ||
    reqOrigin ||
    `${req.protocol}://${reqHost}`
  ).replace(/\/$/, '')
}

function makeBooking(order) {
  return {
    id: bookingId(),
    orderId: order.orderId,
    societyId: order.societyId || DEFAULT_SOCIETY_ID,
    listingId: order.listingId,
    listingTitle: order.listingTitle,
    listingImage: order.listingImage,
    start: order.start,
    end: order.end,
    days: order.quote.days,
    subtotal: order.quote.subtotal,
    serviceFee: order.quote.serviceFee,
    deposit: order.quote.deposit,
    total: order.quote.total,
    customer: order.customer,
    createdAt: new Date().toISOString(),
    status: 'confirmed',
    mode: order.mode,
  }
}

app.get('/api/health', async (_req, res) => {
  let databaseOk = true
  if (hasSupabase) {
    try {
      await readDb()
    } catch (error) {
      databaseOk = false
      console.error('Health check could not reach Supabase:', error.message)
    }
  }
  res.status(databaseOk ? 200 : 503).json({
    ok: databaseOk,
    service: 'renthood-api',
    cashfree: CASHFREE_ENV,
    storage: persistenceInfo(),
  })
})

app.get('/api/config', (_req, res) => {
  res.json({
    defaultSocietyId: DEFAULT_SOCIETY_ID,
    exchangeRadiusKm: EXCHANGE_RADIUS_KM,
    societies,
    requiresAccessCode: Boolean(SOCIETY_ACCESS_CODE),
    cashfreeConfigured: hasCashfreeKeys,
    cashfreeEnvironment: CASHFREE_ENV,
    paymentMode: hasCashfreeKeys ? 'cashfree' : 'handover',
    upiId: UPI_ID || null,
    upiPayeeName: UPI_PAYEE_NAME,
    clarityId: CLARITY_PROJECT_ID || null,
    posthogKey: POSTHOG_KEY || null,
    posthogHost: POSTHOG_HOST,
    whatsappNumber: process.env.VITE_WHATSAPP_NUMBER || '919148738996',
    storage: persistenceInfo(),
  })
})

app.get('/api/listings', async (req, res, next) => {
  try {
    const db = await readDb()
    const societyFilter = cleanString(req.query.society, 80)
    const originSociety = societyFilter ? societyBySlug[societyFilter] : null
    const latParam = req.query.lat !== undefined ? Number(req.query.lat) : NaN
    const lngParam = req.query.lng !== undefined ? Number(req.query.lng) : NaN
    const hasCoords = Number.isFinite(latParam) && Number.isFinite(lngParam)
    const originPoint = hasCoords ? { lat: latParam, lng: lngParam } : originSociety
    const radiusKm =
      req.query.radiusKm !== undefined && Number.isFinite(Number(req.query.radiusKm))
        ? Math.max(0, Number(req.query.radiusKm))
        : EXCHANGE_RADIUS_KM
    const approvedUserListings = db.listings.filter(
      (item) => item.approvalStatus === 'approved',
    )
    const combined = [...seedListings, ...approvedUserListings]
      .map((item) => {
        const itemSocietyId = item.societyId || DEFAULT_SOCIETY_ID
        const itemSociety = societyBySlug[itemSocietyId]
        const distanceKm = originPoint ? distanceKmBetween(originPoint, itemSociety) : 0
        return {
          ...item,
          societyId: itemSocietyId,
          distanceKm: Number.isFinite(distanceKm) ? distanceKm : 0,
        }
      })
    const filtered = originPoint
      ? combined.filter((item) => {
          const itemSociety = societyBySlug[item.societyId]
          return distanceKmBetween(originPoint, itemSociety) <= radiusKm
        })
      : combined
    const allowedListingIds = new Set(filtered.map((item) => item.id))
    const bookedRanges = db.bookings
      .filter((booking) => booking.status !== 'cancelled' && allowedListingIds.has(booking.listingId))
      .map((booking) => ({
        listingId: booking.listingId,
        start: booking.start,
        end: booking.end,
      }))
    res.json({ listings: filtered, bookedRanges, exchangeRadiusKm: radiusKm })
  } catch (error) {
    next(error)
  }
})

app.post('/api/listings', async (req, res, next) => {
  try {
    const body = req.body || {}
    if (SOCIETY_ACCESS_CODE && cleanString(body.societyCode, 60) !== SOCIETY_ACCESS_CODE) {
      res.status(403).json({ error: 'Invalid society resident access code.' })
      return
    }
    const requestedSocietyId = cleanString(body.societyId, 80) || DEFAULT_SOCIETY_ID
    const society = societyBySlug[requestedSocietyId]
    if (!society) {
      res.status(400).json({ error: 'Choose a supported residential society.' })
      return
    }
    const category = cleanString(body.category, 40)
    if (!categorySlugs.has(category)) {
      res.status(400).json({ error: 'Choose one of the supported categories.' })
      return
    }
    const listingType = body.listingType === 'donate' ? 'donate' : 'rent'
    const isDonation = listingType === 'donate'
    const title = cleanString(body.title, 80)
    const description = cleanString(body.description, 1000)
    const pricePerDay = isDonation ? 0 : Number(body.pricePerDay)
    const deposit = isDonation ? 0 : Number(body.deposit)
    if (title.length < 4) {
      res.status(400).json({ error: 'Give the listing a title of at least 4 characters.' })
      return
    }
    if (description.length < 4) {
      res.status(400).json({ error: 'Add a description of at least 4 characters.' })
      return
    }
    if (!isDonation && (!Number.isFinite(pricePerDay) || pricePerDay < 49 || pricePerDay > 5000)) {
      res.status(400).json({ error: 'Daily price must be between ₹49 and ₹5,000.' })
      return
    }
    if (!isDonation && (!Number.isFinite(deposit) || deposit < 0 || deposit > 20000)) {
      res.status(400).json({ error: 'Deposit must be between ₹0 and ₹20,000.' })
      return
    }
    const ownerName = cleanString(body.owner?.name, 60)
    const ownerPhone = normalizeIndianMobile(body.owner?.phone || '')
    const ownerFlat = cleanString(body.owner?.flat, 20)
    if (ownerName.length < 2) {
      res.status(400).json({ error: 'Enter your name (at least 2 characters).' })
      return
    }
    if (!isValidIndianMobile(ownerPhone)) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' })
      return
    }
    const pickupSpot = cleanString(body.location, 80) || society.towers[0]
    const listing = {
      id: `user_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      societyId: society.slug,
      listingType,
      approvalStatus: 'pending',
      title,
      subtitle: cleanString(body.subtitle, 80) || (isDonation ? `Free donation in ${society.name}` : `Listed in ${society.name}`),
      category,
      pricePerDay,
      deposit,
      image: cleanString(body.image, 6_000_000) || categories.find((item) => item.slug === category).image,
      location: pickupSpot,
      distanceKm: 0,
      rating: 5,
      reviewCount: 0,
      owner: {
        name: ownerName,
        initials: ownerName
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
        phone: ownerPhone || undefined,
        flat: ownerFlat || undefined,
        since: '2026',
        responseTime: '~5 min',
        superhost: false,
      },
      condition: cleanString(body.condition, 40) || 'Very good',
      useCase: isDonation ? 'Free community giveaway' : 'New listing',
      includes: cleanString(body.includes, 120) || 'See description',
      description,
      features: isDonation
        ? [`Free donation`, `${society.name} resident`, 'Admin validated']
        : [`${society.name} resident`, 'Same-society pickup', 'Flexible handover'],
      handover: `Pickup from ${pickupSpot}${ownerFlat ? `, Flat ${ownerFlat}` : ''}, ${society.name}. Coordinate on WhatsApp after booking.`,
      badge: isDonation ? 'Free donation' : 'Resident listing',
      availableToday: body.availableToday !== false,
      isUserListing: true,
    }

    try {
      listing.image = await persistListingImage(listing.image, listing.id)
    } catch (error) {
      console.error('Listing image upload failed:', error.message)
      res.status(502).json({
        error: 'The listing image could not be saved. Check the Supabase Storage bucket and try again.',
      })
      return
    }

    const db = await readDb()
    db.listings.unshift(listing)
    await writeDb(db)
    res.status(201).json({ listing })
  } catch (error) {
    next(error)
  }
})

app.post('/api/create-order', async (req, res, next) => {
  try {
    const body = req.body || {}
    if (SOCIETY_ACCESS_CODE && cleanString(body.societyCode, 60) !== SOCIETY_ACCESS_CODE) {
      res.status(403).json({ error: 'Invalid society resident access code.' })
      return
    }
    const listingId = cleanString(body.listingId, 100)
    const requestedSocietyId = cleanString(body.societyId, 80)
    const start = cleanString(body.start, 10)
    const end = cleanString(body.end, 10)
    const customer = {
      name: cleanString(body.customer?.name, 80),
      email: cleanString(body.customer?.email, 120),
      phone: normalizeIndianMobile(body.customer?.phone || ''),
      tower: cleanString(body.customer?.tower, 30),
      flat: cleanString(body.customer?.flat, 20),
    }

    if (!isDate(start) || !isDate(end)) {
      res.status(400).json({ error: 'Choose a valid pickup and return date.' })
      return
    }
    const today = new Date().toISOString().slice(0, 10)
    if (start < today) {
      res.status(400).json({ error: 'Pickup cannot be in the past.' })
      return
    }
    if (
      customer.name.length < 2 ||
      (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) ||
      !isValidIndianMobile(customer.phone)
    ) {
      res.status(400).json({ error: 'Add a valid name and 10-digit Indian mobile number (starting with 6–9).' })
      return
    }

    const db = await readDb()
    const listing = [...seedListings, ...db.listings].find((item) => item.id === listingId)
    if (!listing) {
      res.status(404).json({ error: 'That listing could not be found.' })
      return
    }
    if (listing.approvalStatus === 'pending' || listing.approvalStatus === 'rejected') {
      res.status(403).json({ error: 'This listing is still awaiting admin validation.' })
      return
    }
    const listingSocietyId = listing.societyId || DEFAULT_SOCIETY_ID
    const listingSociety = societyBySlug[listingSocietyId]
    if (requestedSocietyId && requestedSocietyId !== listingSocietyId) {
      const requestedSociety = societyBySlug[requestedSocietyId]
      const distance = distanceKmBetween(requestedSociety, listingSociety)
      if (!requestedSociety || distance > EXCHANGE_RADIUS_KM) {
        res.status(403).json({
          error: `Exchanges are only allowed within ${EXCHANGE_RADIUS_KM} km of your society. This item is in ${listingSociety?.name || 'another society'} (${Number.isFinite(distance) ? `${distance} km` : 'out of range'}).`,
        })
        return
      }
    }
    const conflict = findConflictingBooking(db.bookings, listing.id, start, end)
    if (conflict) {
      res.status(409).json({
        error: `Already booked from ${conflict.start} to ${conflict.end}. Please pick different dates.`,
      })
      return
    }
    const quote = quoteFor(listing, start, end)
    if (!quote) {
      res.status(400).json({ error: 'That date range is not valid. Please choose dates within 60 days.' })
      return
    }

    const id = orderId()
    const mode = hasCashfreeKeys && quote.total > 0 ? 'cashfree' : 'handover'
    let paymentSessionId = null
    let cashfreeOrderId = null

    if (mode === 'cashfree') {
      try {
        const payload = {
          order_amount: quote.total,
          order_currency: 'INR',
          order_id: id,
          customer_details: {
            customer_id: `cust_${customer.phone}`,
            customer_name: customer.name,
            customer_email: customer.email || `resident.${customer.phone}@renthood.in`,
            customer_phone: customer.phone,
          },
          order_meta: {
            return_url: `${appOrigin(req)}/checkout/return?order_id={order_id}`,
            notify_url: process.env.CASHFREE_WEBHOOK_URL || undefined,
          },
          order_note: `RentHood — ${listing.title} · ${quote.days} day(s)`,
          order_tags: { listingId: listing.id, bookingSource: 'web' },
        }
        const cfOrder = await cashfreeRequest('/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        paymentSessionId = cfOrder.payment_session_id
        cashfreeOrderId = cfOrder.order_id
      } catch (error) {
        console.error('Cashfree order creation failed:', error.message, error.details)
        res.status(502).json({
          error: 'Cashfree could not start this payment. Please try again in a moment.',
        })
        return
      }
    }

    const order = {
      orderId: id,
      societyId: listingSocietyId,
      cashfreeOrderId,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.image,
      start,
      end,
      quote,
      customer,
      mode,
      environment: CASHFREE_ENV,
      paymentSessionId,
      status: 'CREATED',
      createdAt: new Date().toISOString(),
    }

    const latestDb = await readDb()
    latestDb.orders.unshift(order)
    await writeDb(latestDb)

    res.status(201).json({
      mode,
      orderId: id,
      amount: quote.total,
      paymentSessionId: paymentSessionId || undefined,
      environment: CASHFREE_ENV,
      quote,
    })
  } catch (error) {
    next(error)
  }
})

app.post('/api/confirm-order', async (req, res, next) => {
  try {
    const body = req.body || {}
    const id = cleanString(body.orderId, 100)
    const fallbackToHandover = Boolean(body.fallbackToHandover)
    const db = await readDb()
    const order = db.orders.find((item) => item.orderId === id)
    if (!order) {
      res.status(404).json({ error: 'Order not found.' })
      return
    }
    if (order.mode === 'cashfree' && fallbackToHandover) {
      order.mode = 'handover'
    }
    if (order.mode !== 'demo' && order.mode !== 'handover') {
      res.status(400).json({ error: 'Live orders must be confirmed by Cashfree.' })
      return
    }
    if (order.status === 'PAID') {
      const existing = db.bookings.find((booking) => booking.orderId === order.orderId)
      res.json({ booking: existing, order })
      return
    }
    const conflict = findConflictingBooking(db.bookings, order.listingId, order.start, order.end)
    if (conflict) {
      res.status(409).json({
        error: `Those dates (${conflict.start} to ${conflict.end}) were just booked by another resident.`,
      })
      return
    }
    order.status = 'PAID'
    order.paidAt = new Date().toISOString()
    const booking = makeBooking(order)
    db.bookings.unshift(booking)
    await writeDb(db)
    res.json({ booking, order })
  } catch (error) {
    next(error)
  }
})

app.get('/api/verify-order', async (req, res, next) => {
  try {
    const id = cleanString(req.query.orderId, 100)
    const db = await readDb()
    const order = db.orders.find((item) => item.orderId === id)
    if (!order) {
      res.status(404).json({ error: 'Order not found.' })
      return
    }

    if (order.status === 'PAID') {
      const existing = db.bookings.find((booking) => booking.orderId === order.orderId)
      res.json({ status: 'PAID', booking: existing || null })
      return
    }

    if (order.mode === 'demo' || order.mode === 'handover') {
      res.json({ status: order.status, booking: null })
      return
    }

    try {
      const cfOrder = await cashfreeRequest(`/orders/${encodeURIComponent(order.cashfreeOrderId || order.orderId)}`)
      const status = cfOrder.order_status || 'ACTIVE'
      if (status === 'PAID') {
        order.status = 'PAID'
        order.paidAt = new Date().toISOString()
        const booking = makeBooking(order)
        db.bookings.unshift(booking)
        await writeDb(db)
        res.json({ status: 'PAID', booking })
        return
      }
      res.json({ status, booking: null })
    } catch (error) {
      console.error('Cashfree verification failed:', error.message)
      res.status(502).json({ error: 'Could not verify the payment with Cashfree.' })
    }
  } catch (error) {
    next(error)
  }
})

app.post('/api/cashfree-webhook', async (req, res, next) => {
  try {
    if (!hasCashfreeKeys || !verifyCashfreeWebhookSignature(req)) {
      res.status(401).json({ error: 'Invalid webhook signature.' })
      return
    }
    const orderData = req.body?.data?.order
    const paymentStatus = req.body?.data?.payment?.payment_status
    const id = cleanString(orderData?.order_id, 100)
    if (!id) {
      res.status(200).json({ ok: true })
      return
    }
    if (paymentStatus === 'SUCCESS') {
      const db = await readDb()
      const order = db.orders.find((item) => item.orderId === id || item.cashfreeOrderId === id)
      if (order && order.status !== 'PAID') {
        order.status = 'PAID'
        order.paidAt = new Date().toISOString()
        const existing = db.bookings.find((booking) => booking.orderId === order.orderId)
        if (!existing) {
          db.bookings.unshift(makeBooking(order))
        }
        await writeDb(db)
      }
    }
    res.status(200).json({ ok: true })
  } catch (error) {
    next(error)
  }
})

app.get('/api/account', async (req, res, next) => {
  try {
    const phone = normalizeIndianMobile(req.query.phone || '')
    if (!isValidIndianMobile(phone)) {
      res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' })
      return
    }
    const db = await readDb()
    const myListings = db.listings.filter(
      (item) => normalizeIndianMobile(item.owner?.phone || '') === phone,
    )
    const myBookings = db.bookings.filter(
      (booking) => normalizeIndianMobile(booking.customer?.phone || '') === phone,
    )
    res.json({
      phone,
      listings: myListings,
      bookings: myBookings,
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/listings', async (req, res, next) => {
  try {
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Invalid admin token.' })
      return
    }
    const db = await readDb()
    res.json({
      listings: db.listings,
      bookings: db.bookings,
    })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/pending-listings', async (req, res, next) => {
  try {
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Admin token required.' })
      return
    }
    const db = await readDb()
    const pending = db.listings.filter((item) => item.approvalStatus === 'pending')
    res.json({ pending })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/listings/:id/approve', async (req, res, next) => {
  try {
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Admin token required.' })
      return
    }
    const id = cleanString(req.params.id, 100)
    const db = await readDb()
    const listing = db.listings.find((item) => item.id === id)
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' })
      return
    }
    listing.approvalStatus = 'approved'
    listing.approvedAt = new Date().toISOString()
    await writeDb(db)
    res.json({ listing })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/listings/:id/reject', async (req, res, next) => {
  try {
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Admin token required.' })
      return
    }
    const id = cleanString(req.params.id, 100)
    const db = await readDb()
    const listing = db.listings.find((item) => item.id === id)
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' })
      return
    }
    listing.approvalStatus = 'rejected'
    await writeDb(db)
    res.json({ listing })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/admin/listings/:id', async (req, res, next) => {
  try {
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Admin token required.' })
      return
    }
    const id = cleanString(req.params.id, 100)
    const db = await readDb()
    const before = db.listings.length
    db.listings = db.listings.filter((item) => item.id !== id)
    if (db.listings.length === before) {
      res.status(404).json({ error: 'Listing not found.' })
      return
    }
    await writeDb(db)
    res.json({ ok: true, id })
  } catch (error) {
    next(error)
  }
})

app.get('/api/bookings', async (req, res, next) => {
  try {
    const db = await readDb()
    const requestedOrderId = cleanString(req.query.orderId, 100)
    if (requestedOrderId) {
      const booking = db.bookings.find((item) => item.orderId === requestedOrderId)
      res.json({ bookings: booking ? [booking] : [] })
      return
    }
    if (!ADMIN_TOKEN || req.get('x-admin-token') !== ADMIN_TOKEN) {
      res.status(401).json({ error: 'Admin token required to list all bookings.' })
      return
    }
    res.json({ bookings: db.bookings })
  } catch (error) {
    next(error)
  }
})

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' })
})

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(500).json({ error: 'Something unexpected happened. Please try again.' })
})

if (fs.existsSync(distDir)) {
  const indexHtmlPath = path.join(distDir, 'index.html')
  app.use(express.static(distDir, { maxAge: '1h', index: false }))
  app.get('/item/:id', async (req, res) => {
    try {
      const html = await fs.promises.readFile(indexHtmlPath, 'utf8')
      const listing = (await allListings()).find((item) => item.id === req.params.id)
      if (!listing) {
        res.send(html)
        return
      }
      const origin = appOrigin(req)
      const society = societyBySlug[listing.societyId || DEFAULT_SOCIETY_ID]
      const priceLabel =
        listing.listingType === 'donate' || listing.pricePerDay === 0
          ? 'Free donation (₹0)'
          : `₹${listing.pricePerDay}/day`
      const ogTitle = `${listing.title} — ${priceLabel} · ${society?.name || 'RentHood'}`
      const ogDesc = `${listing.condition} · Pickup: ${listing.location}${society ? `, ${society.name}` : ''}. ${listing.description || ''}`.slice(0, 200)
      const ogImage = listing.image?.startsWith('http')
        ? listing.image
        : `${origin}${listing.image?.startsWith('/') ? listing.image : '/images/hero.webp'}`
      const ogUrl = `${origin}/item/${encodeURIComponent(listing.id)}`
      const metaTags = [
        `<meta property="og:site_name" content="RentHood" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`,
        `<meta property="og:description" content="${escapeHtmlAttr(ogDesc)}" />`,
        `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`,
        `<meta property="og:image:secure_url" content="${escapeHtmlAttr(ogImage)}" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="900" />`,
        `<meta property="og:url" content="${escapeHtmlAttr(ogUrl)}" />`,
        `<meta name="twitter:card" content="summary_large_image" />`,
        `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`,
        `<meta name="twitter:description" content="${escapeHtmlAttr(ogDesc)}" />`,
        `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`,
      ].join('\n    ')
      const injected = html
        .replace(/<meta\s+(?:property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\s*/gi, '')
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(ogTitle)}</title>`)
        .replace('</head>', `    ${metaTags}\n  </head>`)
      res.type('html').send(injected)
    } catch {
      res.sendFile(indexHtmlPath)
    }
  })
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/') && req.accepts('html')) {
      res.sendFile(indexHtmlPath)
      return
    }
    next()
  })
}

app.listen(PORT, () => {
  console.log(`\n  RentHood API → http://localhost:${PORT}`)
  console.log(`  Cashfree: ${hasCashfreeKeys ? `${CASHFREE_ENV} keys loaded` : 'demo mode (no keys)'}`)
  console.log(`  Storage: ${hasSupabase ? 'Supabase Postgres + Storage' : 'local JSON + embedded images'}`)
  if (!fs.existsSync(distDir)) console.log('  Frontend: run `npm run dev` for Vite HMR\n')
})
