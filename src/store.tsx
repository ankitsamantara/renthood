import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import seedData from '../shared/listings.json'
import type { AccountUser, Booking, Listing, ListingDraft, Society, UserLocation } from './types'
import {
  DEFAULT_EXCHANGE_RADIUS_KM,
  DEFAULT_SOCIETY_ID,
  distanceKmBetween,
  findNearestSociety,
  newId,
  normalizeIndianMobile,
  societies,
  societiesWithinRadius,
  societyBySlug,
} from './lib'
import { initAnalytics, trackEvent } from './analytics'
import {
  fetchSharedListings,
  saveSharedBooking,
  saveSharedListing,
  sharedStoreEnabled,
} from './mvpStore'

const seedListings = seedData as unknown as Listing[]
const LISTINGS_KEY = 'renthood:user-listings'
const WISHLIST_KEY = 'renthood:wishlist'
const BOOKINGS_KEY = 'renthood:bookings'
const SOCIETY_KEY = 'renthood:society'
const ACCOUNT_KEY = 'renthood:account'
const USER_LOCATION_KEY = 'renthood:user-location'

const DEFAULT_USER_LOCATION: UserLocation = {
  lat: societies[0].lat,
  lng: societies[0].lng,
  label: `Near ${societies[0].name}`,
  source: 'default',
}

function resolveInitialSociety(): string {
  try {
    const param = new URLSearchParams(window.location.search).get('society')
    if (param && societyBySlug[param]) {
      localStorage.setItem(SOCIETY_KEY, param)
      return param
    }
    const saved = localStorage.getItem(SOCIETY_KEY)
    if (saved && societyBySlug[saved]) return saved
  } catch {
    // Ignore storage/URL errors.
  }
  return DEFAULT_SOCIETY_ID
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be full or unavailable in private mode. The session still works.
  }
}

interface Toast {
  id: number
  message: string
  tone: 'success' | 'info'
}

interface AppConfig {
  paymentMode: 'cashfree' | 'handover'
  exchangeRadiusKm: number
  upiId: string | null
  upiPayeeName: string
}

interface BookedRange {
  listingId: string
  start: string
  end: string
}

interface AppContextValue {
  societies: Society[]
  activeSociety: Society
  nearbySocieties: Society[]
  exchangeRadiusKm: number
  userLocation: UserLocation
  locating: boolean
  detectUserLocation: () => Promise<UserLocation | null>
  resetToServiceableZone: () => void
  setSociety: (slug: string) => void
  config: AppConfig
  listings: Listing[]
  isOutsideServiceRadius: boolean
  bookedRanges: BookedRange[]
  wishlist: string[]
  bookings: Booking[]
  accountUser: AccountUser | null
  loginWithPhone: (input: { name: string; phone: string; email?: string; flat?: string }) => AccountUser
  logout: () => void
  currentUser: { name: string; email: string; phone: string; initials: string }
  toast: Toast | null
  notify: (message: string, tone?: Toast['tone']) => void
  dismissToast: () => void
  toggleWishlist: (id: string) => void
  addListing: (draft: ListingDraft) => Promise<Listing>
  addBooking: (booking: Booking) => void
  getListing: (id: string) => Listing | undefined
}

const AppContext = createContext<AppContextValue | null>(null)

function initialsFrom(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'RH'
  )
}

const guestUser = {
  name: 'Resident',
  email: '',
  phone: '',
  initials: 'RH',
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [societyId, setSocietyId] = useState<string>(resolveInitialSociety)
  const [userLocation, setUserLocation] = useState<UserLocation>(() => {
    const saved = readStorage<UserLocation>(USER_LOCATION_KEY, DEFAULT_USER_LOCATION)
    if (saved.source === 'gps' && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
      const { society, distanceKm } = findNearestSociety(saved)
      return {
        ...saved,
        label:
          distanceKm <= DEFAULT_EXCHANGE_RADIUS_KM
            ? `Near ${society.name}`
            : `${distanceKm} km from ${society.name}`,
      }
    }
    return DEFAULT_USER_LOCATION
  })
  const [locating, setLocating] = useState(false)
  const [accountUser, setAccountUser] = useState<AccountUser | null>(() =>
    readStorage<AccountUser | null>(ACCOUNT_KEY, null),
  )
  const [config, setConfig] = useState<AppConfig>({
    paymentMode: 'handover',
    exchangeRadiusKm: DEFAULT_EXCHANGE_RADIUS_KM,
    upiId: null,
    upiPayeeName: 'RentHood',
  })
  const [customListings, setCustomListings] = useState<Listing[]>(() =>
    readStorage<Listing[]>(LISTINGS_KEY, []).filter(
      (listing) => listing.approvalStatus === 'approved',
    ),
  )
  const [remoteListings, setRemoteListings] = useState<Listing[]>([])
  const [bookedRanges, setBookedRanges] = useState<BookedRange[]>([])
  const [wishlist, setWishlist] = useState<string[]>(() =>
    readStorage<string[]>(WISHLIST_KEY, []),
  )
  const [bookings, setBookings] = useState<Booking[]>(() =>
    readStorage<Booking[]>(BOOKINGS_KEY, []),
  )
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | null>(null)

  const activeSociety = societyBySlug[societyId] ?? societies[0]

  useEffect(() => {
    let cancelled = false

    async function loadConfig() {
      try {
        const response = await fetch('/api/config')
        if (!response.ok) return
        const data = (await response.json()) as Partial<AppConfig> & {
          clarityId?: string | null
          posthogKey?: string | null
          posthogHost?: string | null
        }
        if (!cancelled) {
          setConfig({
            paymentMode: data.paymentMode === 'cashfree' ? 'cashfree' : 'handover',
            exchangeRadiusKm:
              typeof data.exchangeRadiusKm === 'number' && Number.isFinite(data.exchangeRadiusKm)
                ? data.exchangeRadiusKm
                : DEFAULT_EXCHANGE_RADIUS_KM,
            upiId: typeof data.upiId === 'string' && data.upiId ? data.upiId : null,
            upiPayeeName: data.upiPayeeName || 'RentHood',
          })
          initAnalytics({
            clarityId: data.clarityId,
            posthogKey: data.posthogKey,
            posthogHost: data.posthogHost,
          })
        }
      } catch {
        // Offline/static fallback keeps handover defaults and Vite env analytics if present.
        initAnalytics({})
      }
    }

    loadConfig()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadListings() {
      try {
        const response = await fetch('/api/listings')
        if (!response.ok) throw new Error('API unavailable')
        const data = (await response.json()) as {
          listings?: Listing[]
          bookedRanges?: BookedRange[]
        }
        if (cancelled || !Array.isArray(data.listings)) return
        setRemoteListings(data.listings.filter((listing) => listing.isUserListing))
        if (Array.isArray(data.bookedRanges)) {
          setBookedRanges(data.bookedRanges)
        }
        // Server is the source of truth; clear stale local-only listings so admin deletions/rejections take effect immediately.
        setCustomListings([])
        try {
          localStorage.removeItem(LISTINGS_KEY)
        } catch {
          // Ignore storage errors.
        }
      } catch {
        // On the static beta host there is no API. Use the shared test store when
        // configured; otherwise the seeded catalogue + local storage still works.
        if (!sharedStoreEnabled) return
        const shared = await fetchSharedListings()
        if (!cancelled) setRemoteListings(shared)
      }
    }

    loadListings()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => writeStorage(LISTINGS_KEY, customListings), [customListings])
  useEffect(() => writeStorage(WISHLIST_KEY, wishlist), [wishlist])
  useEffect(() => writeStorage(BOOKINGS_KEY, bookings), [bookings])
  useEffect(() => writeStorage(USER_LOCATION_KEY, userLocation), [userLocation])
  useEffect(() => {
    try {
      if (accountUser) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(accountUser))
      else localStorage.removeItem(ACCOUNT_KEY)
    } catch {
      // Ignore storage errors.
    }
  }, [accountUser])

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const notify = useCallback(
    (message: string, tone: Toast['tone'] = 'success') => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
      setToast({ id: Date.now(), message, tone })
      toastTimer.current = window.setTimeout(() => setToast(null), 3600)
    },
    [],
  )

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    setToast(null)
  }, [])

  const currentUser = useMemo(
    () =>
      accountUser
        ? {
            name: accountUser.name,
            email: accountUser.email || '',
            phone: accountUser.phone,
            initials: accountUser.initials,
          }
        : guestUser,
    [accountUser],
  )

  const loginWithPhone = useCallback(
    (input: { name: string; phone: string; email?: string; flat?: string }): AccountUser => {
      const cleanName = input.name.trim()
      const cleanPhone = normalizeIndianMobile(input.phone)
      const next: AccountUser = {
        name: cleanName,
        phone: cleanPhone,
        email: input.email?.trim() || undefined,
        flat: input.flat?.trim() || undefined,
        initials: initialsFrom(cleanName),
      }
      setAccountUser(next)
      notify(`Signed in as ${next.name} (+91 ${next.phone})`)
      return next
    },
    [notify],
  )

  const logout = useCallback(() => {
    setAccountUser(null)
    notify('Signed out of your account', 'info')
  }, [notify])

  const allListings = useMemo(() => {
    const map = new Map<string, Listing>()
    for (const listing of seedListings) {
      map.set(listing.id, { ...listing, societyId: listing.societyId || DEFAULT_SOCIETY_ID })
    }
    for (const listing of remoteListings) {
      if (listing.approvalStatus !== 'approved') continue
      map.set(listing.id, { ...listing, societyId: listing.societyId || DEFAULT_SOCIETY_ID })
    }
    for (const listing of customListings) {
      if (listing.approvalStatus !== 'approved') continue
      map.set(listing.id, { ...listing, societyId: listing.societyId || DEFAULT_SOCIETY_ID })
    }
    return [...map.values()]
  }, [customListings, remoteListings])

  const nearbySocieties = useMemo(
    () =>
      societies.filter(
        (society) => distanceKmBetween(userLocation, society) <= config.exchangeRadiusKm,
      ),
    [userLocation, config.exchangeRadiusKm],
  )

  const { listings, isOutsideServiceRadius } = useMemo(() => {
    const mapped = allListings
      .map((listing) => {
        const listingSociety = societyBySlug[listing.societyId]
        const km = listingSociety ? distanceKmBetween(userLocation, listingSociety) : Infinity
        return { ...listing, distanceKm: km }
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)

    const withinRadius = mapped.filter((listing) => listing.distanceKm <= config.exchangeRadiusKm)
    if (withinRadius.length > 0) {
      return { listings: withinRadius, isOutsideServiceRadius: false }
    }
    // Never show an empty screen when GPS drifts or user browses from outside 1 km —
    // fall back to showing the nearest serviceable society cluster sorted by distance.
    return { listings: mapped, isOutsideServiceRadius: mapped.length > 0 }
  }, [allListings, userLocation, config.exchangeRadiusKm])

  const detectUserLocation = useCallback((): Promise<UserLocation | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        notify('Location detection is not supported in this browser.', 'info')
        resolve(null)
        return
      }
      setLocating(true)
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocating(false)
          const coords = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          }
          const { society, distanceKm } = findNearestSociety(coords)
          const nextLoc: UserLocation = {
            lat: coords.lat,
            lng: coords.lng,
            label:
              distanceKm <= config.exchangeRadiusKm
                ? `Near ${society.name}`
                : `${distanceKm} km from ${society.name}`,
            source: 'gps',
          }
          setUserLocation(nextLoc)
          setSocietyId(society.slug)
          if (distanceKm <= config.exchangeRadiusKm) {
            notify(`Location updated — showing items within ${config.exchangeRadiusKm} km of you`)
          } else {
            notify(
              `You're ${distanceKm} km from ${society.name}. Showing available items in our nearest society cluster — or tap the location pill to pick your society.`,
              'info',
            )
          }
          resolve(nextLoc)
        },
        () => {
          setLocating(false)
          notify('Could not access GPS location — using default Sarjapur 1 km zone.', 'info')
          resolve(null)
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      )
    })
  }, [config.exchangeRadiusKm, notify])

  const resetToServiceableZone = useCallback(() => {
    setUserLocation(DEFAULT_USER_LOCATION)
    setSocietyId(DEFAULT_SOCIETY_ID)
    notify(`Showing serviceable listings within ${config.exchangeRadiusKm} km of ${societies[0].name}`, 'info')
  }, [config.exchangeRadiusKm, notify])

  const setSociety = useCallback(
    (slug: string) => {
      if (!societyBySlug[slug]) return
      const nextSociety = societyBySlug[slug]
      setSocietyId(slug)
      setUserLocation({
        lat: nextSociety.lat,
        lng: nextSociety.lng,
        label: `Near ${nextSociety.name}`,
        source: 'default',
      })
      try {
        localStorage.setItem(SOCIETY_KEY, slug)
      } catch {
        // Ignore storage errors.
      }
      const nearby = societiesWithinRadius(nextSociety, config.exchangeRadiusKm)
      const label =
        nearby.length > 1
          ? `Switched to ${nextSociety.name} (+${nearby.length - 1} societies within ${config.exchangeRadiusKm} km)`
          : `Switched to ${nextSociety.name} (within ${config.exchangeRadiusKm} km)`
      notify(label, 'info')
      trackEvent('society_selected', { societyId: slug, societyName: nextSociety.name })
    },
    [notify, config.exchangeRadiusKm],
  )

  const toggleWishlist = useCallback(
    (id: string) => {
      setWishlist((current) => {
        const saved = current.includes(id)
        notify(saved ? 'Removed from your saved items' : 'Saved for later', 'info')
        return saved ? current.filter((item) => item !== id) : [...current, id]
      })
    },
    [notify],
  )

  const addListing = useCallback(
    async (draft: ListingDraft) => {
      const targetSocietyId = draft.societyId || activeSociety.slug
      const targetSociety = societyBySlug[targetSocietyId] ?? activeSociety
      const hostName = draft.ownerName?.trim() || currentUser.name
      const hostPhone = draft.ownerPhone?.replace(/\D/g, '') || ''
      const hostFlat = draft.ownerFlat?.trim() || ''
      const hostInitials =
        hostName
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join('')
          .toUpperCase() || currentUser.initials
      const isDonation = draft.listingType === 'donate'
      const localListing: Listing = {
        id: newId('user'),
        societyId: targetSociety.slug,
        listingType: isDonation ? 'donate' : 'rent',
        approvalStatus: 'pending',
        title: draft.title,
        subtitle:
          draft.subtitle?.trim() ||
          (isDonation ? `Free donation in ${targetSociety.name}` : `Listed in ${targetSociety.name}`),
        category: draft.category,
        pricePerDay: isDonation ? 0 : draft.pricePerDay,
        deposit: isDonation ? 0 : draft.deposit,
        image: draft.image || '/images/category-kids.webp',
        location: draft.location,
        distanceKm: 0,
        rating: 5,
        reviewCount: 0,
        owner: {
          name: hostName,
          initials: hostInitials,
          phone: hostPhone || undefined,
          flat: hostFlat || undefined,
          since: '2026',
          responseTime: '~5 min',
          superhost: false,
        },
        condition: draft.condition,
        useCase: isDonation ? 'Free community giveaway' : 'New listing',
        includes: draft.includes?.trim() || 'See description',
        description: draft.description,
        features: isDonation
          ? ['Free donation', `${targetSociety.name} resident`, 'Admin validated']
          : [`${targetSociety.name} resident`, 'Same-society pickup', 'Flexible handover'],
        handover: `Pickup from ${draft.location}${hostFlat ? `, Flat ${hostFlat}` : ''}, ${targetSociety.name}. Coordinate on WhatsApp after the booking.`,
        badge: isDonation ? 'Free donation' : 'Resident listing',
        availableToday: draft.availableToday ?? true,
        isUserListing: true,
      }

      // Every new user listing goes through admin verification before appearing publicly.
      let apiResponded = false
      try {
        const response = await fetch('/api/listings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...draft,
            societyId: targetSociety.slug,
            owner: {
              name: hostName,
              phone: hostPhone,
              flat: hostFlat,
            },
          }),
        })
      const contentType = response.headers.get('content-type') || ''
      // On a static-only host, /api/* often returns index.html. Treat that as
      // an unavailable API and fall through to local/shared storage.
      if (!contentType.includes('application/json')) throw new Error('API unavailable')
      apiResponded = true
      const data = (await response.json()) as { listing?: Listing; error?: string }
      if (!response.ok) throw new Error(data.error || 'Could not save the listing')
      if (data.listing) {
        if (data.listing.approvalStatus === 'pending') {
          setCustomListings((current) => current.filter((item) => item.id !== localListing.id))
          return { ...data.listing, isUserListing: true }
        }
        setCustomListings((current) =>
          current.map((item) =>
            item.id === localListing.id ? { ...data.listing!, isUserListing: true } : item,
          ),
        )
        return { ...data.listing, isUserListing: true }
      }
    } catch (error) {
      if (apiResponded) {
        // The API is reachable but rejected the listing or image. Surface it so
        // the host does not believe a failed image upload was published.
        setCustomListings((current) => current.filter((item) => item.id !== localListing.id))
        throw error
      }
      // The static beta host has no server API; publish to the shared test store
      // when one is configured so other testers can see the listing.
      if (sharedStoreEnabled) {
        const shared = await saveSharedListing(localListing)
        if (shared) {
          setRemoteListings((current) => [shared, ...current.filter((item) => item.id !== shared.id)])
          return shared
        }
      }
    }

    return localListing
  }, [activeSociety, currentUser])

  const addBooking = useCallback((booking: Booking) => {
    setBookings((current) => [booking, ...current.filter((item) => item.id !== booking.id)])
    if (sharedStoreEnabled) {
      saveSharedBooking(booking).catch(() => undefined)
    }
  }, [])

  const getListing = useCallback(
    (id: string) => allListings.find((listing) => listing.id === id),
    [allListings],
  )

  const value = useMemo<AppContextValue>(
    () => ({
      societies,
      activeSociety,
      nearbySocieties,
      exchangeRadiusKm: config.exchangeRadiusKm,
      userLocation,
      locating,
      detectUserLocation,
      resetToServiceableZone,
      setSociety,
      config,
      listings,
      isOutsideServiceRadius,
      bookedRanges,
      wishlist,
      bookings,
      accountUser,
      loginWithPhone,
      logout,
      currentUser,
      toast,
      notify,
      dismissToast,
      toggleWishlist,
      addListing,
      addBooking,
      getListing,
    }),
    [
      activeSociety,
      nearbySocieties,
      userLocation,
      locating,
      detectUserLocation,
      resetToServiceableZone,
      setSociety,
      config,
      listings,
      isOutsideServiceRadius,
      bookedRanges,
      wishlist,
      bookings,
      accountUser,
      loginWithPhone,
      logout,
      currentUser,
      toast,
      notify,
      dismissToast,
      toggleWishlist,
      addListing,
      addBooking,
      getListing,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
