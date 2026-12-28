export type CategorySlug = 'kids-toys' | 'board-games' | 'diy-tools' | 'other' | 'books'
export type ListingType = 'rent' | 'donate'
export type ApprovalStatus = 'approved' | 'pending' | 'rejected'

export interface Society {
  slug: string
  name: string
  city: string
  lat: number
  lng: number
  towers: string[]
  pickupSpots: string[]
  status: 'pilot' | 'preview'
}

export interface Owner {
  name: string
  initials: string
  phone?: string
  flat?: string
  since: string
  responseTime: string
  superhost: boolean
}

export interface Listing {
  id: string
  societyId: string
  listingType?: ListingType
  approvalStatus?: ApprovalStatus
  title: string
  subtitle: string
  category: CategorySlug
  pricePerDay: number
  threeDayPrice?: number
  weeklyPrice?: number
  monthlyPrice?: number
  deposit: number
  threeDayDeposit?: number
  weeklyDeposit?: number
  monthlyDeposit?: number
  image: string
  location: string
  distanceKm: number
  rating: number
  reviewCount: number
  owner: Owner
  condition: string
  useCase: string
  includes: string
  description: string
  features: string[]
  handover: string
  badge: string
  availableToday: boolean
  availableFrom?: string
  availableTo?: string
  isUserListing?: boolean
}

export interface Category {
  slug: CategorySlug
  name: string
  shortName: string
  tagline: string
  description: string
  image: string
  startingAt: number
  count: number
  accent: 'butter' | 'coral' | 'mint'
  icon: 'toy' | 'dice' | 'hammer' | 'package' | 'book'
}

export interface UserLocation {
  lat: number
  lng: number
  label: string
  source: 'gps' | 'default'
}

export interface AccountUser {
  name: string
  phone: string
  email?: string
  flat?: string
  initials: string
}

export interface Customer {
  name: string
  email: string
  phone: string
  tower?: string
  flat?: string
}

export interface Quote {
  days: number
  subtotal: number
  serviceFee: number
  deposit: number
  total: number
  ownerEarnings: number
}

export interface Booking {
  id: string
  orderId: string
  societyId?: string
  listingId: string
  listingTitle: string
  listingImage: string
  start: string
  end: string
  days: number
  subtotal: number
  serviceFee: number
  deposit: number
  total: number
  customer: Customer
  createdAt: string
  status: 'confirmed' | 'completed'
  mode: 'handover' | 'demo' | 'cashfree'
  borrowerPaymentVerified?: boolean
  lenderPayoutStatus?: 'pending' | 'paid'
  lenderPaidAt?: string
  depositRefundStatus?: 'held' | 'refunded'
  depositRefundedAt?: string
  lenderName?: string
  lenderPhone?: string
  payoutDueDate?: string
}

export interface ListingDraft {
  societyId?: string
  listingType?: ListingType
  title: string
  subtitle?: string
  category: CategorySlug
  pricePerDay: number
  threeDayPrice?: number
  weeklyPrice?: number
  monthlyPrice?: number
  deposit: number
  threeDayDeposit?: number
  weeklyDeposit?: number
  monthlyDeposit?: number
  location: string
  condition: string
  includes?: string
  description: string
  image: string
  availableToday?: boolean
  availableFrom?: string
  availableTo?: string
  ownerName?: string
  ownerPhone?: string
  ownerFlat?: string
}

export interface OrderResponse {
  mode: 'handover' | 'demo' | 'cashfree'
  orderId: string
  amount: number
  paymentSessionId?: string
  environment?: 'sandbox' | 'production'
  quote: Quote
}
