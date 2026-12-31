import type { Category, CategorySlug, Listing, Quote, Society } from './types'
import categoriesData from '../shared/categories.json'
import societiesData from '../shared/societies.json'

export const categories = categoriesData as Category[]
export const societies = societiesData as Society[]
export const societyBySlug = Object.fromEntries(
  societies.map((society) => [society.slug, society]),
) as Record<string, Society>
export const DEFAULT_SOCIETY_ID = societies[0].slug
export const DEFAULT_EXCHANGE_RADIUS_KM = 1

export function distanceKmBetween(a: Pick<Society, 'lat' | 'lng'>, b: Pick<Society, 'lat' | 'lng'>): number {
  if (a.lat === b.lat && a.lng === b.lng) return 0
  const toRad = (deg: number) => (deg * Math.PI) / 180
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

export function societiesWithinRadius(origin: Society, radiusKm = DEFAULT_EXCHANGE_RADIUS_KM): Society[] {
  return societies.filter((candidate) => distanceKmBetween(origin, candidate) <= radiusKm)
}

export function findNearestSociety(coords: { lat: number; lng: number }): {
  society: Society
  distanceKm: number
} {
  let best = societies[0]
  let bestKm = distanceKmBetween(coords, best)
  for (const candidate of societies.slice(1)) {
    const km = distanceKmBetween(coords, candidate)
    if (km < bestKm) {
      best = candidate
      bestKm = km
    }
  }
  return { society: best, distanceKm: bestKm }
}

export function googleMapsEmbedUrl(society: Pick<Society, 'lat' | 'lng' | 'name'>) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(`${society.lat},${society.lng}`)}&z=16&output=embed`
}

export function googleMapsLink(society: Pick<Society, 'lat' | 'lng' | 'name'>, pickupSpot?: string) {
  const query = pickupSpot ? `${pickupSpot}, ${society.name}, Bengaluru` : `${society.lat},${society.lng}`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

export const categoryBySlug = Object.fromEntries(
  categories.map((category) => [category.slug, category]),
) as Record<CategorySlug, Category>

export const SUPPORT_WHATSAPP_NUMBER = '919953455617'

export const DEMO_WHATSAPP_NUMBER = (
  import.meta.env.VITE_WHATSAPP_NUMBER || SUPPORT_WHATSAPP_NUMBER
).replace(/\D/g, '')

export const PLATFORM_FEE_RATE = 0.06
export const HOST_COMMISSION_RATE = 0.1

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

/**
 * Generates a crisp 1-line subtitle (<= 52 chars) from a listing's description
 * or "what's included" field so every product card has a meaningful summary.
 */
export function summarizeSubtitle(description?: string, includes?: string, maxLen = 52): string {
  const clean = (value?: string) =>
    String(value || '')
      .replace(/\s+/g, ' ')
      .trim()

  const desc = clean(description)
  const inc = clean(includes)
  const genericInc = /^see description$|^you decide$/i.test(inc)
  const source = desc || (!genericInc ? inc : '')
  if (!source) return ''

  // Prefer the first sentence or clause
  const firstChunk = source.split(/(?<=[.!?])\s+|\s+[•|—–]\s+/)[0].trim()
  const candidate = firstChunk.replace(/[.!?,;:\s]+$/, '')
  if (candidate.length <= maxLen) return candidate

  const clipped = candidate.slice(0, maxLen)
  const lastSpace = clipped.lastIndexOf(' ')
  return `${(lastSpace > 18 ? clipped.slice(0, lastSpace) : clipped).replace(/[,;:\s-]+$/, '')}…`
}

export function formatINR(value: number) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`
}

export function parseISODate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function toISODate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addDays(date: Date, days: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function defaultDates() {
  const start = new Date()
  return {
    start: toISODate(start),
    end: toISODate(addDays(start, 2)),
  }
}

export function daysBetween(start: string, end: string) {
  const startDate = parseISODate(start)
  const endDate = parseISODate(end)
  return Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1,
  )
}

export function isValidDateRange(start: string, end: string) {
  if (!start || !end) return false
  const startDate = parseISODate(start)
  const endDate = parseISODate(end)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return startDate >= today && endDate >= startDate
}

export function formatDate(value: string, options?: Intl.DateTimeFormatOptions) {
  return parseISODate(value).toLocaleDateString(
    'en-IN',
    options ?? { day: 'numeric', month: 'short' },
  )
}

export function formatDateRange(start: string, end: string) {
  const startDate = parseISODate(start)
  const endDate = parseISODate(end)
  const sameMonth = startDate.getMonth() === endDate.getMonth()
  const startLabel = startDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: sameMonth ? undefined : 'short',
  })
  const endLabel = endDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  })
  return `${startLabel} – ${endLabel}`
}

export const CONDITIONS = [
  'Unopened · Sealed box',
  'Barely used · Original box & all parts',
  'Lightly used · Clean, all parts intact',
  'Moderately used · Normal wear, works great',
  'Heavily used · Visible wear, fully functional',
] as const

export type ItemCondition = (typeof CONDITIONS)[number]

/**
 * Prefixed daily rent & refundable deposit matrix by category and condition,
 * calibrated to ~4-6% of typical Indian retail MRP per day.
 */
export const PREFIXED_RATES: Record<
  CategorySlug,
  Record<ItemCondition, { price: number; deposit: number }>
> = {
  'kids-toys': {
    'Unopened · Sealed box': { price: 249, deposit: 600 },
    'Barely used · Original box & all parts': { price: 219, deposit: 500 },
    'Lightly used · Clean, all parts intact': { price: 179, deposit: 400 },
    'Moderately used · Normal wear, works great': { price: 149, deposit: 300 },
    'Heavily used · Visible wear, fully functional': { price: 129, deposit: 250 },
  },
  'board-games': {
    'Unopened · Sealed box': { price: 179, deposit: 450 },
    'Barely used · Original box & all parts': { price: 159, deposit: 400 },
    'Lightly used · Clean, all parts intact': { price: 129, deposit: 300 },
    'Moderately used · Normal wear, works great': { price: 109, deposit: 250 },
    'Heavily used · Visible wear, fully functional': { price: 99, deposit: 200 },
  },
  'diy-tools': {
    'Unopened · Sealed box': { price: 299, deposit: 1000 },
    'Barely used · Original box & all parts': { price: 269, deposit: 900 },
    'Lightly used · Clean, all parts intact': { price: 219, deposit: 700 },
    'Moderately used · Normal wear, works great': { price: 179, deposit: 500 },
    'Heavily used · Visible wear, fully functional': { price: 149, deposit: 400 },
  },
  other: {
    'Unopened · Sealed box': { price: 199, deposit: 500 },
    'Barely used · Original box & all parts': { price: 179, deposit: 450 },
    'Lightly used · Clean, all parts intact': { price: 139, deposit: 350 },
    'Moderately used · Normal wear, works great': { price: 119, deposit: 250 },
    'Heavily used · Visible wear, fully functional': { price: 99, deposit: 200 },
  },
  books: {
    'Unopened · Sealed box': { price: 79, deposit: 250 },
    'Barely used · Original box & all parts': { price: 69, deposit: 200 },
    'Lightly used · Clean, all parts intact': { price: 49, deposit: 150 },
    'Moderately used · Normal wear, works great': { price: 39, deposit: 100 },
    'Heavily used · Visible wear, fully functional': { price: 29, deposit: 100 },
  },
}

export const CONDITION_MULTIPLIERS: Record<string, number> = {
  'Unopened · Sealed box': 0.95,
  'Barely used · Original box & all parts': 0.85,
  'Lightly used · Clean, all parts intact': 0.75,
  'Moderately used · Normal wear, works great': 0.65,
  'Heavily used · Visible wear, fully functional': 0.5,
  // Legacy labels kept for existing listings
  'Brand new': 0.95,
  'Like new': 0.85,
  Excellent: 0.8,
  'Very good': 0.75,
  Good: 0.7,
  'Gently used': 0.5,
}

export const DEFAULT_CATEGORY_MRP: Record<CategorySlug, number> = {
  'kids-toys': 2500,
  'board-games': 2200,
  'diy-tools': 4500,
  books: 600,
  other: 3500,
}

export interface CrvPricing {
  mrp: number
  multiplier: number
  crv: number
  riskTier: 'Low Risk' | 'Medium Risk' | 'High Risk'
  dailyRatePct: number
  depositPct: number
  recommendedDaily: number
  minDaily: number
  maxDaily: number
  recommendedDeposit: number
  weeklyRate: number
  monthlyRate: number
  highValueCapped: boolean
}

export function calculateCrvPricing(
  category: CategorySlug,
  condition: string,
  rawMrp: number,
): CrvPricing {
  const mrp = Math.max(100, Math.round(Number.isFinite(rawMrp) && rawMrp > 0 ? rawMrp : DEFAULT_CATEGORY_MRP[category] ?? 2000))
  const multiplier = CONDITION_MULTIPLIERS[condition as ItemCondition] ?? 0.75
  const crv = Math.max(100, Math.round((mrp * multiplier) / 10) * 10)

  const isLowRisk = category === 'books' || category === 'board-games' || category === 'kids-toys'
  const riskTier: CrvPricing['riskTier'] = isLowRisk ? 'Low Risk' : 'Medium Risk'
  const dailyRatePct = isLowRisk ? 0.025 : 0.035
  const baseDepositPct = isLowRisk ? 0.2 : 0.3
  const highValueCapped = crv >= 25000
  const depositPct = highValueCapped ? Math.min(baseDepositPct, 0.35) : baseDepositPct

  const dailyFloor = isLowRisk ? 50 : 80
  const depositFloor = isLowRisk ? 200 : 300

  const minDaily = Math.min(crv, dailyFloor)
  const maxDaily = crv
  const rawDaily = Math.round((crv * dailyRatePct) / 10) * 10
  const recommendedDaily = Math.min(maxDaily, Math.max(minDaily, rawDaily))

  const rawDeposit = Math.round((crv * depositPct) / 50) * 50
  const recommendedDeposit = Math.min(crv, Math.max(Math.min(crv, depositFloor), rawDeposit))

  const weeklyRate = Math.round((recommendedDaily * 3.5) / 10) * 10
  const monthlyRate = Math.round((recommendedDaily * 9) / 10) * 10

  return {
    mrp,
    multiplier,
    crv,
    riskTier,
    dailyRatePct,
    depositPct,
    recommendedDaily,
    minDaily,
    maxDaily,
    recommendedDeposit,
    weeklyRate,
    monthlyRate,
    highValueCapped,
  }
}

export function multiDaySubtotal(pricePerDay: number, days: number) {
  if (days <= 0 || pricePerDay <= 0) return 0
  const weeklyCap = Math.round((pricePerDay * 3.5) / 10) * 10
  const monthlyCap = Math.round((pricePerDay * 9) / 10) * 10
  if (days >= 30) {
    return Math.round((pricePerDay * 9 * (days / 30)) / 10) * 10
  }
  if (days >= 7) {
    return Math.min(monthlyCap, Math.round((pricePerDay * 3.5 * (days / 7)) / 10) * 10)
  }
  return Math.min(pricePerDay * days, weeklyCap)
}

export function prefixedRateFor(category: CategorySlug, condition: string): { price: number; deposit: number } {
  const table = PREFIXED_RATES[category] ?? PREFIXED_RATES.other
  return table[condition as ItemCondition] ?? table['Lightly used · Clean, all parts intact']
}

export function quoteFor(listing: Listing, start: string, end: string): Quote {
  const days = daysBetween(start, end)
  if (listing.listingType === 'donate' || listing.pricePerDay === 0) {
    return { days, subtotal: 0, serviceFee: 0, deposit: 0, total: 0, ownerEarnings: 0 }
  }
  const subtotal = multiDaySubtotal(listing.pricePerDay, days)
  const serviceFee = Math.max(19, Math.round(subtotal * PLATFORM_FEE_RATE))
  const deposit = listing.deposit
  const total = subtotal + serviceFee + deposit
  const ownerEarnings = subtotal - Math.round(subtotal * HOST_COMMISSION_RATE)
  return { days, subtotal, serviceFee, deposit, total, ownerEarnings }
}

export function normalizeIndianMobile(raw: string) {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1)
  return digits.slice(0, 10)
}

export function isValidIndianMobile(raw: string) {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobile(raw))
}

export function formatIndianMobile(raw?: string) {
  const digits = normalizeIndianMobile(raw || '')
  if (digits.length !== 10) return ''
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`
}

export function societyBroadcastMessage(listing: Listing, societyName: string, url: string) {
  const isDonation = listing.listingType === 'donate' || listing.pricePerDay === 0
  const categoryName = categoryBySlug[listing.category]?.name ?? listing.category
  const priceLine = isDonation
    ? '- Price: *Free Donation (₹0)*'
    : `- Rent: *${formatINR(listing.pricePerDay)}/day* (refundable deposit ${formatINR(listing.deposit)})`
  const pickupLine = listing.owner.flat
    ? `${listing.location}, Flat ${listing.owner.flat}, ${societyName}`
    : `${listing.location}, ${societyName}`
  const contactPhone = formatIndianMobile(listing.owner.phone)
  const contactLine = contactPhone
    ? `- Contact: ${listing.owner.name} (${contactPhone})`
    : `- Lender: ${listing.owner.name}`
  const descSnippet = listing.description
    ? listing.description.trim().slice(0, 140) + (listing.description.trim().length > 140 ? '...' : '')
    : ''

  return [
    `Hi ${societyName} neighbours,`,
    '',
    isDonation
      ? `Giving away for free: *${listing.title}* (${categoryName} | ${listing.condition})`
      : `Available to rent: *${listing.title}* (${categoryName} | ${listing.condition})`,
    descSnippet ? `- Details: ${descSnippet}` : '',
    priceLine,
    `- Pickup: ${pickupLine}`,
    contactLine,
    '',
    `View photos & book: ${url}`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function societyGroupBroadcastUrl(listing: Listing, societyName: string, url: string) {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(societyBroadcastMessage(listing, societyName, url))}`
}

function formatWhatsappNumber(raw?: string) {
  const digits = (raw || '').replace(/\D/g, '')
  if (!digits) return DEMO_WHATSAPP_NUMBER
  if (digits.length === 10) return `91${digits}`
  return digits
}

export function whatsappLink(message: string, phone?: string) {
  return `https://wa.me/${formatWhatsappNumber(phone)}?text=${encodeURIComponent(message)}`
}

export function listingWhatsappLink(listing: Listing, societyName?: string) {
  const category = categoryBySlug[listing.category]?.name ?? listing.category
  const society = societyName || societyBySlug[listing.societyId]?.name || 'my society'
  return whatsappLink(
    `Check out "${listing.title}" (${category}) available to rent in ${society} on RentHood — ${formatINR(listing.pricePerDay)}/day (pickup: ${listing.location}).`,
    listing.owner.phone,
  )
}

export function inquiryWhatsappLink(listing: Listing, start: string, end: string, societyName?: string) {
  const society = societyName || societyBySlug[listing.societyId]?.name || 'my society'
  return whatsappLink(
    `Hi ${listing.owner.name}! I have a question about "${listing.title}" (${formatINR(listing.pricePerDay)}/day) in ${listing.location}, ${society}.\n\nDates: ${formatDateRange(start, end)}\n\nIs it available?`,
    listing.owner.phone,
  )
}

export function bookingWhatsappLink(
  listing: Listing,
  start: string,
  end: string,
  flatInfo?: string,
  societyName?: string,
) {
  const society = societyName || societyBySlug[listing.societyId]?.name || 'my society'
  const flatLine = flatInfo ? `\nMy flat: ${flatInfo}` : ''
  return whatsappLink(
    `Hi ${listing.owner.name}! I just booked "${listing.title}" on RentHood (${society}).\n\nDates: ${formatDateRange(start, end)}\nPickup: ${listing.location}${flatLine}\n\nCan we coordinate handover?`,
    listing.owner.phone,
  )
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export async function optimizeImage(file: File, maxWidth = 1200) {
  const dataUrl = await fileToDataUrl(file)
  const image = new Image()
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('Could not read that image'))
    image.src = dataUrl
  })
  const ratio = Math.min(1, maxWidth / image.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * ratio)
  canvas.height = Math.round(image.height * ratio)
  const context = canvas.getContext('2d')
  if (!context) return dataUrl
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

export function shortOrderId(id: string) {
  const compact = id.replace(/^rh_/, '').replace(/^local-/, '')
  return `#${compact.slice(-8).toUpperCase()}`
}
