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

function multiDaySubtotal(pricePerDay, days) {
  if (days <= 0 || pricePerDay <= 0) return 0
  const weeklyCap = Math.round((pricePerDay * 3.5) / 10) * 10
  const monthlyCap = Math.round((pricePerDay * 9) / 10) * 10
  if (days >= 30) return Math.round((pricePerDay * 9 * (days / 30)) / 10) * 10
  if (days >= 7) return Math.min(monthlyCap, Math.round((pricePerDay * 3.5 * (days / 7)) / 10) * 10)
  return Math.min(pricePerDay * days, weeklyCap)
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
  const subtotal = multiDaySubtotal(listing.pricePerDay, days)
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

function summarizeSubtitle(description, includes, maxLen = 52) {
  const desc = cleanString(description, 500)
  const inc = cleanString(includes, 120)
  const source = desc || (!/^see description$|^you decide$/i.test(inc) ? inc : '')
  if (!source) return ''
  const firstChunk = source.split(/(?<=[.!?])\s+|\s+[•|—–]\s+/)[0].trim()
  const candidate = firstChunk.replace(/[.!?,;:\s]+$/, '')
  if (candidate.length <= maxLen) return candidate
  const clipped = candidate.slice(0, maxLen)
  const lastSpace = clipped.lastIndexOf(' ')
  return `${(lastSpace > 18 ? clipped.slice(0, lastSpace) : clipped).replace(/[,;:\s-]+$/, '')}…`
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
    const todayIso = new Date().toISOString().slice(0, 10)
    const approvedUserListings = db.listings.filter(
      (item) =>
        item.approvalStatus === 'approved' &&
        (!item.availableTo || String(item.availableTo) >= todayIso),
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

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim()
}

function titleFromProductUrl(urlObj) {
  const segments = urlObj.pathname
    .split('/')
    .map((part) => decodeURIComponent(part || '').trim())
    .filter(Boolean)
  // Amazon: /<Product-Name>/dp/<ASIN>  |  Flipkart: /<product-name>/p/<id>
  const dpIdx = segments.findIndex((s) => s === 'dp' || s === 'gp' || s === 'p')
  const candidate = dpIdx > 0 ? segments[dpIdx - 1] : segments[0] || ''
  if (!candidate || /^[A-Z0-9]{8,}$/i.test(candidate)) return ''
  return candidate
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .slice(0, 70)
}

function cleanRetailTitle(raw) {
  return decodeHtmlEntities(raw)
    .replace(/\s*[:|–-]\s*(Amazon\.in|Amazon\.com|Flipkart\.com|Buy .*? Online.*|Toys & Games|Books|Home & Kitchen).*$/i, '')
    .replace(/^Buy\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70)
}

function extractMeta(html, attrName, attrValue) {
  const re = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    'i',
  )
  const match = html.match(re)
  return decodeHtmlEntities(match?.[1] || match?.[2] || '')
}

function parseProductHtml(html, finalUrl) {
  let title = ''
  let description = ''
  let includes = ''
  let image = ''
  let mrp = null

  // 1. Amazon productTitle (most accurate when present)
  const amzTitle = html.match(/id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i)
  if (amzTitle?.[1]) {
    title = cleanRetailTitle(amzTitle[1].replace(/<[^>]+>/g, ''))
  }

  // 2. JSON-LD Product schema
  const ldMatches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim())
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed['@graph']
          ? parsed['@graph']
          : [parsed]
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue
        const type = Array.isArray(node['@type']) ? node['@type'].join(' ') : String(node['@type'] || '')
        if (/Product|Book/i.test(type)) {
          if (!title && typeof node.name === 'string') title = cleanRetailTitle(node.name)
          if (!description && typeof node.description === 'string') {
            description = decodeHtmlEntities(node.description)
          }
          if (!image && node.image) {
            if (typeof node.image === 'string') image = node.image
            else if (Array.isArray(node.image) && typeof node.image[0] === 'string') image = node.image[0]
            else if (typeof node.image?.url === 'string') image = node.image.url
          }
          if (!mrp && node.offers) {
            const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers
            const rawPrice = Number(String(offer?.price ?? offer?.lowPrice ?? '').replace(/[^0-9.]/g, ''))
            if (Number.isFinite(rawPrice) && rawPrice >= 50 && rawPrice <= 500000) {
              mrp = Math.round(rawPrice)
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 3. OpenGraph / standard meta tags
  if (!title) {
    const ogTitle = extractMeta(html, 'property', 'og:title') || extractMeta(html, 'name', 'twitter:title')
    if (ogTitle) title = cleanRetailTitle(ogTitle)
  }
  if (!title) {
    const docTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    if (docTitle?.[1]) title = cleanRetailTitle(docTitle[1])
  }

  if (!description) {
    description =
      extractMeta(html, 'property', 'og:description') ||
      extractMeta(html, 'name', 'description') ||
      ''
  }

  // 4. Amazon Included Components spec row (if available)
  const includedSpec = html.match(
    /Included\s+Components[\s\S]{0,200}?<td[^>]*>([\s\S]*?)<\/td>/i,
  )
  if (includedSpec?.[1]) {
    includes = decodeHtmlEntities(includedSpec[1].replace(/<[^>]+>/g, '')).slice(0, 120)
  }

  // 5. Amazon feature bullets (great for description + what's included)
  const bulletsWindow = html.match(/id=["']feature-bullets["'][\s\S]{0,10000}/i)?.[0] || ''
  if (bulletsWindow) {
    const ulMatch = bulletsWindow.match(/<ul[^>]*>([\s\S]*?)<\/ul>/i)?.[1] || bulletsWindow
    const items = [...ulMatch.matchAll(/<span[^>]*class=["'][^"']*a-list-item[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)]
      .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, '')))
      .filter(
        (line) =>
          line.length > 10 &&
          !/^Make sure this fits|^See more product details/i.test(line),
      )
    if (items.length > 0) {
      if (!includes) {
        const boxItem = items.find((line) =>
          /\b(includes?|in the box|contains?|package|set of|pieces?|tiles|cards|components)\b/i.test(line),
        )
        if (boxItem) includes = boxItem.slice(0, 120)
      }
      description = items.slice(0, 3).join(' • ')
    }
  }

  // 6. Image extraction (Amazon hiRes / large / data-old-hires, then OG / Twitter)
  if (!image) {
    const hiRes =
      html.match(/"hiRes"\s*:\s*"(https:\/\/[^"]+)"/i) ||
      html.match(/"large"\s*:\s*"(https:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/i) ||
      html.match(/data-old-hires=["'](https?:\/\/[^"']+)["']/i)
    if (hiRes?.[1]) image = hiRes[1]
  }
  if (!image) {
    image =
      extractMeta(html, 'property', 'og:image') ||
      extractMeta(html, 'name', 'twitter:image') ||
      ''
  }
  if (!image) {
    const landing = html.match(/id=["']landingImage["'][^>]+src=["'](https?:\/\/[^"']+)["']/i)
    if (landing?.[1]) image = landing[1]
  }

  // Filter out generic placeholder/logo images
  if (image && /(amazon-logo|fliplogo|favicon|sprite|transparent-pixel)/i.test(image)) {
    image = ''
  }

  // 7. Retail price (MRP) extraction (Amazon / Flipkart / OG meta)
  if (!mrp) {
    const metaPrice =
      extractMeta(html, 'property', 'product:price:amount') ||
      extractMeta(html, 'property', 'og:price:amount')
    const parsedMeta = Number(String(metaPrice || '').replace(/[^0-9.]/g, ''))
    if (Number.isFinite(parsedMeta) && parsedMeta >= 50 && parsedMeta <= 500000) {
      mrp = Math.round(parsedMeta)
    }
  }
  if (!mrp) {
    const priceMatch =
      html.match(/"priceAmount"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i) ||
      html.match(/class=["'][^"']*a-price-whole[^"']*["'][^>]*>([\d,]+)/i) ||
      html.match(/class=["'][^"']*(?:Nx9bqj|_30jeq3)[^"']*["'][^>]*>₹?\s*([\d,]+)/i)
    if (priceMatch?.[1]) {
      const parsed = Number(priceMatch[1].replace(/,/g, ''))
      if (Number.isFinite(parsed) && parsed >= 50 && parsed <= 500000) {
        mrp = Math.round(parsed)
      }
    }
  }

  // Clean up site boilerplate in description
  description = description
    .replace(/^Buy\s+.+?\s+online at best price in India\.\s*/i, '')
    .replace(/from Flipkart\.com.*$/i, '')
    .replace(/Only Genuine Products\.?/gi, '')
    .replace(/30 Day Replacement Guarantee\.?/gi, '')
    .replace(/Free Shipping\.?\s*Cash on Delivery\.?/gi, '')
    .trim()
    .slice(0, 480)

  if (/^Buy\s+.{0,120}(Board Game|Online|India)/i.test(description) && description.length < 180) {
    description = ''
  }

  // Check for CAPTCHA / bot challenge pages (never bypass — fall back gracefully)
  const looksBlocked =
    !amzTitle &&
    (/robot check|enter the characters you see below|sorry, we just need to make sure you're not a robot|access denied/i.test(
      html.slice(0, 12000),
    ) ||
      /^Amazon\.in$|^Flipkart\.com$/i.test(title))

  if (looksBlocked) {
    const slugTitle = titleFromProductUrl(finalUrl)
    return {
      partial: true,
      title: slugTitle,
      description: '',
      includes: '',
      image: '',
      mrp: null,
    }
  }

  if (!title) {
    title = titleFromProductUrl(finalUrl)
  }

  return {
    partial: !title || (!description && !image),
    title,
    description,
    includes,
    image,
    mrp,
  }
}

function defaultIncludesForCategory(category, title = '') {
  if (category === 'board-games') return 'Complete game box with all pieces, cards & rulebook'
  if (category === 'books') return title ? `Complete copy of ${title}` : 'Complete book in good reading condition'
  if (category === 'diy-tools') return 'Tool unit with standard bits/accessories & carry case'
  if (category === 'kids-toys') return 'Complete play set, cleaned and checked'
  return 'Complete item with standard accessories'
}

async function lookupProductFromWeb(query, category = '') {
  const cleanQuery = String(query || '')
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleanQuery) return { title: '', description: '', includes: '', image: '', webSource: '' }

  let title = ''
  let description = ''
  let includes = ''
  let image = ''
  let webSource = ''

  // Tier 0: Official Google Custom Search API (if configured in .env)
  const cseKey = process.env.GOOGLE_CSE_API_KEY
  const cseCx = process.env.GOOGLE_CSE_CX
  if (cseKey && cseCx) {
    try {
      const cseUrl = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(cseKey)}&cx=${encodeURIComponent(cseCx)}&q=${encodeURIComponent(cleanQuery)}&num=3`
      const cseData = await fetch(cseUrl, { signal: AbortSignal.timeout(6000) }).then((r) => r.json())
      const first = cseData?.items?.[0]
      if (first) {
        title = cleanRetailTitle(first.title || cleanQuery)
        description = decodeHtmlEntities(first.snippet || '')
        image =
          first.pagemap?.cse_image?.[0]?.src ||
          first.pagemap?.metatags?.[0]?.['og:image'] ||
          ''
        webSource = 'Google Search'
      }
    } catch {
      // Fall through to open catalog APIs
    }
  }

  // Tier 1: Open Library (best for books)
  if ((!description || !image) && (category === 'books' || /\b(book|novel|paperback|hardcover|edition)\b/i.test(cleanQuery))) {
    try {
      const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(cleanQuery)}&limit=1`
      const olData = await fetch(olUrl, {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'RentHoodMarketplace/1.0' },
      }).then((r) => r.json())
      const doc = olData?.docs?.[0]
      if (doc) {
        if (!title && doc.title) title = String(doc.title).slice(0, 70)
        if (!image && doc.cover_i) image = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
        const author = Array.isArray(doc.author_name) ? doc.author_name[0] : ''
        if (!includes && author) includes = `Book by ${author}${doc.number_of_pages_median ? ` (${doc.number_of_pages_median} pages)` : ''}`
        if (!description && doc.key) {
          try {
            const work = await fetch(`https://openlibrary.org${doc.key}.json`, {
              signal: AbortSignal.timeout(5000),
              headers: { 'User-Agent': 'RentHoodMarketplace/1.0' },
            }).then((r) => r.json())
            const rawDesc = typeof work?.description === 'string' ? work.description : work?.description?.value || ''
            if (rawDesc) description = decodeHtmlEntities(rawDesc).slice(0, 420)
          } catch {
            // Optional work description
          }
        }
        if (!description && author) {
          description = `${doc.title} by ${author}. Available to borrow from a neighbour in your society.`
        }
        if (title || image || description) webSource = webSource || 'Open Library'
      }
    } catch {
      // Fall through to Wikipedia
    }
  }

  // Tier 2: Wikipedia Search + REST Summary API (great for board games, toys, tools, books & essentials)
  if (!description || !image) {
    const searchQueries = [
      cleanQuery,
      cleanQuery.split(' ').slice(0, 3).join(' '),
      cleanQuery.split(' ').slice(0, 2).join(' '),
    ].filter((q, idx, arr) => q.length >= 3 && arr.indexOf(q) === idx)

    for (const q of searchQueries) {
      try {
        const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`
        const searchData = await fetch(wikiSearchUrl, {
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': 'RentHoodMarketplace/1.0' },
        }).then((r) => r.json())
        const hitTitle = searchData?.query?.search?.[0]?.title
        if (!hitTitle) continue

        const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hitTitle)}`
        const summary = await fetch(summaryUrl, {
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': 'RentHoodMarketplace/1.0' },
        }).then((r) => r.json())

        if (summary?.type === 'disambiguation') continue
        if (!title && summary?.title) title = String(summary.title).slice(0, 70)
        if (!description && summary?.extract) {
          description = decodeHtmlEntities(summary.extract).slice(0, 420)
        }
        if (!image) {
          const wikiImg = summary?.originalimage?.source || summary?.thumbnail?.source || ''
          if (wikiImg && !/\.svg(\?|$)/i.test(wikiImg)) image = wikiImg
        }
        if (description || image) {
          webSource = webSource || 'Web catalog'
          break
        }
      } catch {
        // Try next shorter query
      }
    }
  }

  // Tier 3: Wikimedia Commons photo fallback if still missing photo
  if (!image) {
    try {
      const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`filetype:bitmap ${cleanQuery.split(' ').slice(0, 3).join(' ')}`)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=900&format=json`
      const commonsData = await fetch(commonsUrl, {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'RentHoodMarketplace/1.0' },
      }).then((r) => r.json())
      const pages = Object.values(commonsData?.query?.pages || {})
      for (const page of pages) {
        const info = page?.imageinfo?.[0]
        if (
          info &&
          /image\/(jpeg|png|webp)/i.test(info.mime || '') &&
          (info.width || 0) >= 400 &&
          (info.thumburl || info.url)
        ) {
          image = info.thumburl || info.url
          webSource = webSource || 'Web catalog'
          break
        }
      }
    } catch {
      // No photo fallback
    }
  }

  if (!includes && (title || description)) {
    includes = defaultIncludesForCategory(category, title || cleanQuery)
  }

  return { title, description, includes, image, webSource }
}

app.post('/api/fetch-product-link', async (req, res) => {
  const rawInput = cleanString(req.body?.url, 1000)
  const category = cleanString(req.body?.category, 40)
  if (!rawInput) {
    res.status(400).json({ error: 'Paste an Amazon/Flipkart link or enter an item name.' })
    return
  }

  const looksLikeUrl = /^(https?:\/\/|www\.|[a-z0-9-]+\.(in|com|co|org)\/)/i.test(rawInput)

  // Path A: Direct item name search (no URL required!)
  if (!looksLikeUrl) {
    const web = await lookupProductFromWeb(rawInput, category)
    const foundFields = [
      web.title && 'title',
      web.description && 'description',
      web.includes && "what's included",
      web.image && 'photo',
    ].filter(Boolean)
    res.json({
      ok: true,
      partial: foundFields.length < 3,
      source: web.webSource || 'Web search',
      title: web.title || rawInput.slice(0, 70),
      description: web.description,
      includes: web.includes,
      image: web.image,
      note:
        foundFields.length > 0
          ? `Auto-filled ${foundFields.join(', ')} via ${web.webSource || 'web search'}. Review or edit anything below.`
          : 'Could not find a match — you can fill the details manually below.',
    })
    return
  }

  // Path B: Amazon / Flipkart / public product URL + automatic web-search enrichment
  let parsedUrl
  try {
    parsedUrl = new URL(/^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`)
  } catch {
    res.status(400).json({ error: 'That does not look like a valid URL.' })
    return
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    res.status(400).json({ error: 'Only http/https product links are supported.' })
    return
  }

  const host = parsedUrl.hostname.toLowerCase()
  const isPrivateHost =
    host === 'localhost' ||
    host.endsWith('.local') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|::1|\[::1\])/.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  if (isPrivateHost) {
    res.status(400).json({ error: 'Please paste a public Amazon or Flipkart product URL.' })
    return
  }

  const source = /amazon|amzn/i.test(host)
    ? 'Amazon'
    : /flipkart|fkrt/i.test(host)
      ? 'Flipkart'
      : 'product link'

  let extracted = {
    title: titleFromProductUrl(parsedUrl),
    description: '',
    includes: '',
    image: '',
    mrp: null,
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 7000)
  try {
    const response = await fetch(parsedUrl.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en;q=0.9',
      },
    })
    clearTimeout(timeout)
    const finalUrl = new URL(response.url || parsedUrl.toString())
    if (response.ok) {
      const html = (await response.text()).slice(0, 1_500_000)
      extracted = parseProductHtml(html, finalUrl)
    } else if (!extracted.title) {
      extracted.title = titleFromProductUrl(finalUrl)
    }
  } catch {
    clearTimeout(timeout)
  }

  // Enrich any missing fields via open web search using the extracted title!
  let usedWeb = ''
  if (extracted.title && (!extracted.description || !extracted.image || !extracted.includes)) {
    const web = await lookupProductFromWeb(extracted.title, category)
    if (!extracted.description && web.description) {
      extracted.description = web.description
      usedWeb = web.webSource || 'web search'
    }
    if (!extracted.image && web.image) {
      extracted.image = web.image
      usedWeb = web.webSource || 'web search'
    }
    if (!extracted.includes && web.includes) {
      extracted.includes = web.includes
    }
  }

  const foundFields = [
    extracted.title && 'title',
    extracted.description && 'description',
    extracted.includes && "what's included",
    extracted.image && 'photo',
    extracted.mrp && 'retail price',
  ].filter(Boolean)

  res.json({
    ok: true,
    partial: foundFields.length < 3,
    source: usedWeb ? `${source} + ${usedWeb}` : source,
    title: extracted.title,
    description: extracted.description,
    includes: extracted.includes,
    image: extracted.image,
    mrp: extracted.mrp,
    note:
      foundFields.length === 0
        ? `Could not auto-read details from ${source}. Enter the item name above or fill manually below.`
        : `Auto-filled ${foundFields.join(', ')}${usedWeb ? ` (${source} + ${usedWeb})` : ` from ${source}`}. Review or edit anything below.`,
  })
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
    if (!isDonation && (!Number.isFinite(pricePerDay) || pricePerDay < 30 || pricePerDay > 25000)) {
      res.status(400).json({ error: 'Daily price must be between ₹30 and ₹25,000.' })
      return
    }
    if (!isDonation && (!Number.isFinite(deposit) || deposit < 0 || deposit > 50000)) {
      res.status(400).json({ error: 'Deposit must be between ₹0 and ₹50,000.' })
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
      subtitle:
        cleanString(body.subtitle, 80) ||
        summarizeSubtitle(description, body.includes) ||
        (isDonation ? `Free donation in ${society.name}` : `Listed in ${society.name}`),
      category,
      pricePerDay,
      threeDayPrice: isDonation ? 0 : Number(body.threeDayPrice) || undefined,
      weeklyPrice: isDonation ? 0 : Number(body.weeklyPrice) || undefined,
      monthlyPrice: isDonation ? 0 : Number(body.monthlyPrice) || undefined,
      deposit,
      threeDayDeposit: isDonation ? 0 : Number(body.threeDayDeposit) || undefined,
      weeklyDeposit: isDonation ? 0 : Number(body.weeklyDeposit) || undefined,
      monthlyDeposit: isDonation ? 0 : Number(body.monthlyDeposit) || undefined,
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
      availableFrom: cleanString(body.availableFrom, 20) || undefined,
      availableTo: cleanString(body.availableTo, 20) || undefined,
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

// ---------- OTP Authentication (Fast2SMS / Twilio / Test Mode) ----------
const otpStore = new Map() // phone -> { code, name, expiresAt, attempts }

app.post('/api/auth/send-otp', async (req, res) => {
  const name = cleanString(req.body?.name, 60)
  const phone = normalizeIndianMobile(req.body?.phone || '')
  if (name.length < 2) {
    res.status(400).json({ error: 'Enter your name (at least 2 characters).' })
    return
  }
  if (!isValidIndianMobile(phone)) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' })
    return
  }

  const code = String(crypto.randomInt(100000, 999999))
  otpStore.set(phone, {
    code,
    name,
    expiresAt: Date.now() + 5 * 60 * 1000,
    attempts: 0,
  })

  // Optional live SMS delivery via Fast2SMS or Twilio when env vars are set
  const fast2smsKey = (process.env.FAST2SMS_API_KEY || '').trim()
  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim()
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim()
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim()

  if (fast2smsKey) {
    try {
      const smsRes = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2smsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: code,
          numbers: phone,
        }),
      })
      if (smsRes.ok) {
        res.json({ ok: true, mode: 'sms', message: `OTP sent via SMS to +91 ${phone}.` })
        return
      }
    } catch (error) {
      console.error('Fast2SMS send failed:', error.message)
    }
  } else if (twilioSid && twilioToken && twilioFrom) {
    try {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')
      const params = new URLSearchParams({
        To: `+91${phone}`,
        From: twilioFrom,
        Body: `Your RentHood verification code is ${code}. Valid for 5 minutes.`,
      })
      const smsRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        },
      )
      if (smsRes.ok) {
        res.json({ ok: true, mode: 'sms', message: `OTP sent via SMS to +91 ${phone}.` })
        return
      }
    } catch (error) {
      console.error('Twilio send failed:', error.message)
    }
  }

  // Test/pilot fallback when no SMS provider keys are configured
  res.json({
    ok: true,
    mode: 'demo',
    devOtp: code,
    message: `Verification code generated for +91 ${phone} (SMS test mode).`,
  })
})

app.post('/api/auth/verify-otp', (req, res) => {
  const phone = normalizeIndianMobile(req.body?.phone || '')
  const otp = String(req.body?.otp || '').replace(/\D/g, '').slice(0, 6)
  if (!isValidIndianMobile(phone) || otp.length !== 6) {
    res.status(400).json({ error: 'Enter the 6-digit OTP sent to your mobile number.' })
    return
  }

  const record = otpStore.get(phone)
  if (!record) {
    res.status(400).json({ error: 'OTP expired or not requested. Please tap Send OTP again.' })
    return
  }
  if (Date.now() > record.expiresAt) {
    otpStore.delete(phone)
    res.status(400).json({ error: 'That OTP has expired. Please request a new one.' })
    return
  }
  record.attempts += 1
  if (record.attempts > 5) {
    otpStore.delete(phone)
    res.status(429).json({ error: 'Too many incorrect attempts. Please request a new OTP.' })
    return
  }
  if (record.code !== otp) {
    res.status(401).json({ error: 'Incorrect OTP. Please check and try again.' })
    return
  }

  otpStore.delete(phone)
  res.json({
    ok: true,
    verified: true,
    name: record.name,
    phone,
  })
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
    const myListingIds = new Set(myListings.map((item) => item.id))
    const todayIso = new Date().toISOString().slice(0, 10)
    const listingBookings = db.bookings.filter(
      (booking) =>
        myListingIds.has(booking.listingId) &&
        booking.status !== 'cancelled' &&
        String(booking.end || '') >= todayIso,
    )
    res.json({
      phone,
      listings: myListings,
      bookings: myBookings,
      listingBookings,
    })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/listings/:id', async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 100)
    const body = req.body || {}
    const phone = normalizeIndianMobile(body.phone || '')
    if (!isValidIndianMobile(phone)) {
      res.status(401).json({ error: 'Valid lender mobile number is required to edit a listing.' })
      return
    }
    const db = await readDb()
    const listing = db.listings.find((item) => item.id === id)
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' })
      return
    }
    if (normalizeIndianMobile(listing.owner?.phone || '') !== phone) {
      res.status(403).json({ error: 'Only the lender who created this listing can edit it.' })
      return
    }

    const todayIso = new Date().toISOString().slice(0, 10)
    const activeBookings = db.bookings.filter(
      (booking) =>
        booking.listingId === id &&
        booking.status !== 'cancelled' &&
        String(booking.end || '') >= todayIso,
    )

    const nextAvailableFrom =
      body.availableFrom !== undefined ? cleanString(body.availableFrom, 20) : listing.availableFrom || ''
    const nextAvailableTo =
      body.availableTo !== undefined ? cleanString(body.availableTo, 20) : listing.availableTo || ''
    const nextAvailableToday =
      body.availableToday !== undefined ? Boolean(body.availableToday) : listing.availableToday

    if (nextAvailableFrom && nextAvailableTo && nextAvailableTo < nextAvailableFrom) {
      res.status(400).json({ error: 'Available until date must be on or after Available from date.' })
      return
    }

    // Check whether the updated availability window conflicts with any active paid booking
    for (const booking of activeBookings) {
      const startsBeforeWindow = nextAvailableFrom && String(booking.start || '') < nextAvailableFrom
      const endsAfterWindow = nextAvailableTo && String(booking.end || '') > nextAvailableTo
      const todayBlocked = nextAvailableToday === false && String(booking.start || '') <= todayIso
      if (startsBeforeWindow || endsAfterWindow || todayBlocked) {
        res.status(409).json({
          error: `Your updated availability overlaps with a paid booking (${booking.start} to ${booking.end}). Because the borrower has already paid, please contact RentHood admin on WhatsApp to make this change.`,
          contactAdmin: true,
          conflictBooking: { start: booking.start, end: booking.end, orderId: booking.orderId },
        })
        return
      }
    }

    if (body.title !== undefined) {
      const nextTitle = cleanString(body.title, 80)
      if (nextTitle.length < 4) {
        res.status(400).json({ error: 'Title must be at least 4 characters.' })
        return
      }
      listing.title = nextTitle
    }
    if (body.description !== undefined) {
      const nextDesc = cleanString(body.description, 1000)
      if (nextDesc.length < 4) {
        res.status(400).json({ error: 'Description must be at least 4 characters.' })
        return
      }
      listing.description = nextDesc
      listing.subtitle = summarizeSubtitle(nextDesc, body.includes ?? listing.includes) || listing.subtitle
    }
    if (body.includes !== undefined) {
      listing.includes = cleanString(body.includes, 120) || 'See description'
    }
    if (body.condition !== undefined) {
      const nextCond = cleanString(body.condition, 40)
      if (nextCond) listing.condition = nextCond
    }
    if (body.societyId !== undefined) {
      const nextSoc = cleanString(body.societyId, 80)
      if (societyBySlug[nextSoc]) {
        listing.societyId = nextSoc
      }
    }
    if (body.location !== undefined) {
      const nextLoc = cleanString(body.location, 80)
      if (nextLoc) listing.location = nextLoc
    }
    const isDonation = listing.listingType === 'donate'
    if (!isDonation && body.pricePerDay !== undefined) {
      const nextPrice = Number(body.pricePerDay)
      if (!Number.isFinite(nextPrice) || nextPrice < 30 || nextPrice > 25000) {
        res.status(400).json({ error: 'Daily price must be between ₹30 and ₹25,000.' })
        return
      }
      listing.pricePerDay = Math.round(nextPrice)
    }
    if (!isDonation && body.threeDayPrice !== undefined) {
      const n = Number(body.threeDayPrice)
      if (Number.isFinite(n) && n >= 0) listing.threeDayPrice = Math.round(n)
    }
    if (!isDonation && body.weeklyPrice !== undefined) {
      const n = Number(body.weeklyPrice)
      if (Number.isFinite(n) && n >= 0) listing.weeklyPrice = Math.round(n)
    }
    if (!isDonation && body.monthlyPrice !== undefined) {
      const n = Number(body.monthlyPrice)
      if (Number.isFinite(n) && n >= 0) listing.monthlyPrice = Math.round(n)
    }
    if (!isDonation && body.deposit !== undefined) {
      const nextDeposit = Number(body.deposit)
      if (!Number.isFinite(nextDeposit) || nextDeposit < 0 || nextDeposit > 50000) {
        res.status(400).json({ error: 'Deposit must be between ₹0 and ₹50,000.' })
        return
      }
      listing.deposit = Math.round(nextDeposit)
    }
    if (!isDonation && body.threeDayDeposit !== undefined) {
      const n = Number(body.threeDayDeposit)
      if (Number.isFinite(n) && n >= 0) listing.threeDayDeposit = Math.round(n)
    }
    if (!isDonation && body.weeklyDeposit !== undefined) {
      const n = Number(body.weeklyDeposit)
      if (Number.isFinite(n) && n >= 0) listing.weeklyDeposit = Math.round(n)
    }
    if (!isDonation && body.monthlyDeposit !== undefined) {
      const n = Number(body.monthlyDeposit)
      if (Number.isFinite(n) && n >= 0) listing.monthlyDeposit = Math.round(n)
    }

    listing.availableToday = nextAvailableToday
    listing.availableFrom = nextAvailableFrom || undefined
    listing.availableTo = nextAvailableTo || undefined
    listing.updatedAt = new Date().toISOString()

    await writeDb(db)
    res.json({ ok: true, listing })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/listings/:id', async (req, res, next) => {
  try {
    const id = cleanString(req.params.id, 100)
    const phone = normalizeIndianMobile(req.query.phone || req.body?.phone || '')
    if (!isValidIndianMobile(phone)) {
      res.status(401).json({ error: 'Valid lender mobile number is required to cancel a listing.' })
      return
    }
    const db = await readDb()
    const index = db.listings.findIndex((item) => item.id === id)
    if (index === -1) {
      res.status(404).json({ error: 'Listing not found.' })
      return
    }
    const listing = db.listings[index]
    if (normalizeIndianMobile(listing.owner?.phone || '') !== phone) {
      res.status(403).json({ error: 'Only the lender who created this listing can cancel it.' })
      return
    }

    const todayIso = new Date().toISOString().slice(0, 10)
    const activeBooking = db.bookings.find(
      (booking) =>
        booking.listingId === id &&
        booking.status !== 'cancelled' &&
        String(booking.end || '') >= todayIso,
    )
    if (activeBooking) {
      res.status(409).json({
        error: `This listing cannot be cancelled directly because it has an active paid booking (${activeBooking.start} to ${activeBooking.end}). Please contact RentHood admin on WhatsApp to coordinate.`,
        contactAdmin: true,
        conflictBooking: {
          start: activeBooking.start,
          end: activeBooking.end,
          orderId: activeBooking.orderId,
        },
      })
      return
    }

    db.listings.splice(index, 1)
    await writeDb(db)
    res.json({ ok: true, deletedId: id })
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
