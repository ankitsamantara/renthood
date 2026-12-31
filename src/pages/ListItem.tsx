import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  CircleCheck,
  Info,
  Link2,
  LoaderCircle,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { CategoryIcon } from '../components/CategoryIcon'
import { ListingCard } from '../components/ListingCard'
import { useApp } from '../store'
import { trackEvent } from '../analytics'
import {
  calculateCrvPricing,
  categories,
  categoryBySlug,
  CONDITIONS,
  DEFAULT_CATEGORY_MRP,
  formatINR,
  isValidIndianMobile,
  normalizeIndianMobile,
  optimizeImage,
  societyBroadcastMessage,
  societyGroupBroadcastUrl,
  summarizeSubtitle,
  toISODate,
} from '../lib'
import type { CategorySlug, Listing, ListingDraft, ListingType } from '../types'

const conditions = [...CONDITIONS]

const samplePhotos: Record<CategorySlug, string[]> = {
  'kids-toys': ['/images/kids-train.webp', '/images/kids-lego.webp', '/images/kids-car.webp', '/images/kids-play.webp'],
  'board-games': ['/images/board-catan.webp', '/images/board-chess.webp', '/images/board-night.webp'],
  'diy-tools': ['/images/diy-drill.webp', '/images/diy-hammerdrill.webp', '/images/diy-hammer.webp', '/images/diy-tools.webp'],
  other: ['/images/category-other.jpg', '/images/diy-tools.webp', '/images/board-night.webp'],
  books: ['/images/category-books.jpg'],
}

export function ListItem() {
  const { addListing, currentUser, accountUser, loginWithPhone, societies, activeSociety, notify } = useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initialCategory = params.get('category') as CategorySlug | null
  const validInitialCategory =
    initialCategory && categoryBySlug[initialCategory] ? initialCategory : null

  const [selectedSocietySlug, setSelectedSocietySlug] = useState(activeSociety.slug)
  const listingSociety = societies.find((s) => s.slug === selectedSocietySlug) ?? activeSociety
  const areas = listingSociety.pickupSpots

  const [step, setStep] = useState(1)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [step])
  const [listingType, setListingType] = useState<ListingType>('rent')
  const [category, setCategory] = useState<CategorySlug | null>(validInitialCategory)
  const [title, setTitle] = useState('')
  const [condition, setCondition] = useState('')
  const [area, setArea] = useState(listingSociety.towers[0] || 'Tower A')
  const [ownerName, setOwnerName] = useState(accountUser?.name || '')
  const [ownerPhone, setOwnerPhone] = useState(accountUser?.phone || '')
  const ownerFlat = accountUser?.flat || ''

  useEffect(() => {
    if (accountUser) {
      setOwnerName(accountUser.name)
      setOwnerPhone(accountUser.phone)
    }
  }, [accountUser])

  useEffect(() => {
    setArea(listingSociety.towers[0] || listingSociety.pickupSpots[0] || 'Tower A')
  }, [listingSociety.slug, listingSociety.towers, listingSociety.pickupSpots])
  const [includes, setIncludes] = useState('')
  const [description, setDescription] = useState('')
  const [productUrl, setProductUrl] = useState('')
  const [fetchingLink, setFetchingLink] = useState(false)
  const [linkNote, setLinkNote] = useState('')
  const [image, setImage] = useState('')
  const [mrp, setMrp] = useState<number>(DEFAULT_CATEGORY_MRP[validInitialCategory ?? 'kids-toys'])
  const [mrpInput, setMrpInput] = useState<string>(String(DEFAULT_CATEGORY_MRP[validInitialCategory ?? 'kids-toys']))
  const [mrpFromLink, setMrpFromLink] = useState(false)
  const crvPricing = useMemo(
    () => calculateCrvPricing(category ?? 'kids-toys', condition || 'Very good', mrp),
    [category, condition, mrp],
  )
  const recommendedThreeDay = Math.round((crvPricing.recommendedDaily * 2.5) / 10) * 10
  const recommendedThreeDayDeposit = crvPricing.recommendedDeposit
  const recommendedWeeklyDeposit = Math.min(
    crvPricing.crv,
    Math.round((crvPricing.recommendedDeposit * 1.15) / 50) * 50,
  )
  const recommendedMonthlyDeposit = Math.min(
    crvPricing.crv,
    Math.round((crvPricing.recommendedDeposit * 1.35) / 50) * 50,
  )
  const [price, setPrice] = useState(crvPricing.recommendedDaily)
  const [threeDayPrice, setThreeDayPrice] = useState(recommendedThreeDay)
  const [weeklyPrice, setWeeklyPrice] = useState(crvPricing.weeklyRate)
  const [monthlyPrice, setMonthlyPrice] = useState(crvPricing.monthlyRate)
  const [deposit, setDeposit] = useState(crvPricing.recommendedDeposit)
  const [threeDayDeposit, setThreeDayDeposit] = useState(recommendedThreeDayDeposit)
  const [weeklyDeposit, setWeeklyDeposit] = useState(recommendedWeeklyDeposit)
  const [monthlyDeposit, setMonthlyDeposit] = useState(recommendedMonthlyDeposit)
  const [todayIso] = useState(() => toISODate(new Date()))
  const [availableFrom, setAvailableFrom] = useState(() => toISODate(new Date()))
  const [availableTo, setAvailableTo] = useState('')

  useEffect(() => {
    if (listingType === 'donate') {
      setPrice(0)
      setThreeDayPrice(0)
      setWeeklyPrice(0)
      setMonthlyPrice(0)
      setDeposit(0)
      setThreeDayDeposit(0)
      setWeeklyDeposit(0)
      setMonthlyDeposit(0)
      return
    }
    setPrice(crvPricing.recommendedDaily)
    setThreeDayPrice(recommendedThreeDay)
    setWeeklyPrice(crvPricing.weeklyRate)
    setMonthlyPrice(crvPricing.monthlyRate)
    setDeposit(crvPricing.recommendedDeposit)
    setThreeDayDeposit(recommendedThreeDayDeposit)
    setWeeklyDeposit(recommendedWeeklyDeposit)
    setMonthlyDeposit(recommendedMonthlyDeposit)
  }, [
    listingType,
    crvPricing.recommendedDaily,
    recommendedThreeDay,
    crvPricing.weeklyRate,
    crvPricing.monthlyRate,
    crvPricing.recommendedDeposit,
    recommendedThreeDayDeposit,
    recommendedWeeklyDeposit,
    recommendedMonthlyDeposit,
  ])
  const [availability, setAvailability] = useState(true)
  const [terms, setTerms] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [error, setError] = useState('')
  const [published, setPublished] = useState<Listing | null>(null)
  const [uploadedName, setUploadedName] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const selectedCategory = category ? categoryBySlug[category] : null
  const fallbackImage = selectedCategory?.image ?? '/images/category-kids.webp'
  const previewImage = image || fallbackImage

  const previewListing = useMemo<Listing>(
    () => ({
      id: 'preview',
      societyId: listingSociety.slug,
      listingType,
      title: title || (selectedCategory ? `Your ${selectedCategory.shortName.toLowerCase()} listing` : 'Your item'),
      subtitle:
        summarizeSubtitle(description, includes) ||
        (listingType === 'donate' ? 'Free donation preview' : 'Short summary from your description'),
      category: category ?? 'kids-toys',
      pricePerDay: listingType === 'donate' ? 0 : price,
      deposit: listingType === 'donate' ? 0 : deposit,
      image: previewImage,
      location: area,
      distanceKm: 0,
      rating: 5,
      reviewCount: 0,
      owner: {
        name: ownerName.trim() || currentUser.name,
        initials: (ownerName.trim() || currentUser.name)
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join('')
          .toUpperCase(),
        phone: ownerPhone.replace(/\D/g, '') || undefined,
        flat: ownerFlat.trim() || undefined,
        since: '2026',
        responseTime: '~5 min',
        superhost: false,
      },
      condition,
      useCase: 'Your item',
      includes: includes.trim() || 'You decide',
      description: description || 'Your description will appear here.',
      features: ['Locally owned', 'Handover nearby', 'Flexible dates'],
      handover: `Pickup from ${area}.`,
      badge: 'New listing',
      availableToday: availability,
      isUserListing: true,
    }),
    [title, listingType, category, price, deposit, previewImage, area, currentUser, ownerName, ownerPhone, ownerFlat, condition, includes, description, selectedCategory, availability, listingSociety.slug],
  )

  const phoneValid = isValidIndianMobile(ownerPhone)

  const canContinue =
    step === 1
      ? Boolean(category)
      : step === 2
        ? title.trim().length >= 4 &&
          description.trim().length >= 4 &&
          Boolean(condition) &&
          ownerName.trim().length >= 2 &&
          phoneValid
        : terms && (listingType === 'donate' || (price > 0 && price <= crvPricing.crv))

  function chooseCategory(next: CategorySlug) {
    setCategory(next)
    if (!mrpFromLink) {
      const nextMrp = DEFAULT_CATEGORY_MRP[next] ?? 2000
      setMrp(nextMrp)
      setMrpInput(String(nextMrp))
    }
    setError('')
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('That image is over 8 MB. Try a smaller one.')
      return
    }
    setUploading(true)
    setError('')
    try {
      const optimized = await optimizeImage(file)
      setImage(optimized)
      setUploadedName(file.name)
    } catch {
      setError('We could not read that image. Try another one.')
    } finally {
      setUploading(false)
    }
  }

  async function fetchFromProductLink() {
    const trimmed = productUrl.trim()
    if (!trimmed || fetchingLink) return
    setFetchingLink(true)
    setLinkNote('')
    setError('')
    try {
      const response = await fetch('/api/fetch-product-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, category: category || '' }),
      })
      const data = (await response.json().catch(() => ({}))) as {
        title?: string
        description?: string
        includes?: string
        image?: string
        mrp?: number | null
        note?: string
        error?: string
      }
      if (!response.ok) {
        setLinkNote(data.error || 'Could not read that link. You can enter the details manually below.')
        return
      }
      if (data.title) setTitle(data.title.slice(0, 70))
      if (data.description) setDescription(data.description.slice(0, 500))
      if (data.includes) setIncludes(data.includes.slice(0, 120))
      if (data.image) {
        setImage(data.image)
        setUploadedName('Fetched from product link')
      }
      if (typeof data.mrp === 'number' && data.mrp >= 20) {
        const rounded = Math.round(data.mrp)
        setMrp(rounded)
        setMrpInput(String(rounded))
        setMrpFromLink(true)
      }
      setLinkNote(data.note || 'Details filled! Review or edit any field below.')
    } catch {
      setLinkNote('Could not fetch from that link right now. You can add the details manually below.')
    } finally {
      setFetchingLink(false)
    }
  }

  async function publish() {
    if (!category || !terms) return
    setPublishing(true)
    setError('')
    try {
      const draft: ListingDraft = {
        societyId: listingSociety.slug,
        listingType,
        title: title.trim(),
        subtitle: summarizeSubtitle(description, includes) || undefined,
        category,
        pricePerDay: listingType === 'donate' ? 0 : price,
        threeDayPrice: listingType === 'donate' ? 0 : threeDayPrice,
        weeklyPrice: listingType === 'donate' ? 0 : weeklyPrice,
        monthlyPrice: listingType === 'donate' ? 0 : monthlyPrice,
        deposit: listingType === 'donate' ? 0 : deposit,
        threeDayDeposit: listingType === 'donate' ? 0 : threeDayDeposit,
        weeklyDeposit: listingType === 'donate' ? 0 : weeklyDeposit,
        monthlyDeposit: listingType === 'donate' ? 0 : monthlyDeposit,
        location: area,
        condition,
        includes: includes.trim() || undefined,
        description: description.trim(),
        image: previewImage,
        availableToday: availability,
        availableFrom: availableFrom || undefined,
        availableTo: availableTo || undefined,
        ownerName: ownerName.trim(),
        ownerPhone: normalizeIndianMobile(ownerPhone),
        ownerFlat: ownerFlat.trim(),
      }
      const listing = await addListing(draft)
      if (!accountUser) {
        loginWithPhone({
          name: ownerName.trim(),
          phone: normalizeIndianMobile(ownerPhone),
          flat: ownerFlat.trim() || undefined,
        })
      }
      trackEvent('list_item_published', {
        listingId: listing.id,
        societyId: listing.societyId,
        listingType: listing.listingType ?? listingType,
        category: listing.category,
        pricePerDay: listing.pricePerDay,
      })
      setPublished(listing)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      notify(
        'Listing submitted for admin verification! Track its status in your account.',
      )
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Something went wrong while publishing. Please try again.',
      )
    } finally {
      setPublishing(false)
    }
  }

  async function broadcastWithPhoto(listing: Listing, listingUrl: string) {
    const text = societyBroadcastMessage(listing, activeSociety.name, listingUrl)
    try {
      if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
        const response = await fetch(listing.image)
        const blob = await response.blob()
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg'
        const file = new File([blob], `renthood-${listing.id}.${ext}`, { type: blob.type || 'image/jpeg' })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: listing.title,
            text,
            files: [file],
          })
          return
        }
      }
    } catch {
      // User cancelled or browser blocked file share — fall back to WhatsApp web/app link.
    }
    window.open(societyGroupBroadcastUrl(listing, activeSociety.name, listingUrl), '_blank', 'noopener,noreferrer')
  }

  if (published) {
    const isPending = published.approvalStatus === 'pending'
    const isDonation = published.listingType === 'donate' || published.pricePerDay === 0
    const listingUrl = `${window.location.origin}/item/${published.id}`
    return (
      <main id="main" className="page-shell list-success-page">
        <div className="container">
          <div className="publish-success">
            <div className="publish-confetti" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, index) => <i key={index} />)}
            </div>
            <span className="success-icon"><Check size={30} /></span>
            <span className="eyebrow">{isPending ? 'Sent for admin verification' : "You're live"}</span>
            <h1>
              {isPending ? (
                <>Submitted for<br /><em>verification.</em></>
              ) : (
                <>Your listing is<br /><em>ready to earn.</em></>
              )}
            </h1>
            <p>
              {isPending
                ? `“${published.title}” has been sent to our admin team for validation. Once approved, it will appear publicly in nearby listings and you can share it from your account.`
                : `“${published.title}” is now visible to neighbours nearby. Share it in your society WhatsApp group to get your first booking faster!`}
            </p>
            <div className="publish-success-card">
              <img src={published.image} alt="" />
              <div>
                <span className="eyebrow">{categoryBySlug[published.category].name}</span>
                <h3>{published.title}</h3>
                <p>
                  {isDonation
                    ? 'Free donation · ₹0'
                    : `${formatINR(published.pricePerDay)} / day · ${formatINR(published.deposit)} deposit`}
                </p>
              </div>
              <span className="live-pill"><span /> {isPending ? 'Pending verification' : 'Live'}</span>
            </div>
            <div className="publish-success-actions">
              {isPending ? (
                <>
                  <Link to="/dashboard" className="button button-primary">
                    Track status in My Account <ArrowRight size={17} />
                  </Link>
                  <Link to="/browse" className="button button-outline">
                    Browse
                  </Link>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="button button-whatsapp"
                    onClick={() => broadcastWithPhoto(published, listingUrl)}
                  >
                    <MessageCircle size={17} /> Broadcast with photo to {activeSociety.name} group
                  </button>
                  <Link to={`/item/${published.id}`} className="button button-primary">
                    View your listing <ArrowUpRight size={17} />
                  </Link>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          societyBroadcastMessage(published, activeSociety.name, listingUrl),
                        )
                        notify('Broadcast message copied — paste it into MyGate or WhatsApp!', 'info')
                      } catch {
                        notify('Could not copy message automatically.', 'info')
                      }
                    }}
                  >
                    Copy broadcast text
                  </button>
                </>
              )}
            </div>
            <div className="publish-success-tips">
              <strong>{isPending ? 'What happens next' : 'Three things that help it get booked'}</strong>
              <span><CircleCheck size={15} /> {isPending ? 'Our admin team validates photos & details (usually within a few hours)' : 'Drop the broadcast message in your tower WhatsApp group'}</span>
              <span><CircleCheck size={15} /> {isPending ? 'Once approved, it appears live in listings & details automatically' : 'Keep your weekend availability open'}</span>
              <span><CircleCheck size={15} /> {isPending ? 'Check My Account anytime using your mobile number to see status & broadcast' : 'A clear pickup note builds trust'}</span>
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main id="main" className="page-shell list-page">
      <div className="container">
        <Link to="/" className="back-link"><ArrowLeft size={15} /> Back home</Link>

        <div className="list-head">
          <div>
            <span className="eyebrow">Become a lender</span>
            <h1>List it. <em>Earn from it.</em></h1>
            <p>Turn idle items into easy earnings, completely on your terms.</p>
            <ul className="list-head-points">
              <li><Sparkles size={14} /> AI-assisted photos for quick listings</li>
              <li><ShieldCheck size={14} /> Deposit-protected rentals</li>
              <li><Check size={14} /> Handoff at your door or gate—your choice</li>
              <li><CircleCheck size={14} /> Paid automatically when someone borrows</li>
            </ul>
          </div>
        </div>

        <div className="list-layout">
          <div className="list-form-card">
            <div className="stepper">
              {[1, 2, 3].map((item) => (
                <div key={item} className={step >= item ? 'stepper-item active' : 'stepper-item'}>
                  <span>{step > item ? <Check size={14} /> : item}</span>
                  <div>
                    <strong>{item === 1 ? 'Category' : item === 2 ? 'Details' : 'Price & publish'}</strong>
                    <small>{item === 1 ? 'What are you listing?' : item === 2 ? 'Tell neighbours about it' : 'Set your terms'}</small>
                  </div>
                  {item < 3 && <i />}
                </div>
              ))}
            </div>

            {step === 1 && (
              <div className="form-step">
                <div className="form-step-head">
                  <span className="step-kicker">Step 1 of 3</span>
                </div>

                <div className="listing-type-toggle" role="radiogroup" aria-label="Listing type">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={listingType === 'rent'}
                    className={listingType === 'rent' ? 'active' : ''}
                    onClick={() => setListingType('rent')}
                  >
                    <i className="listing-type-radio" aria-hidden="true" />
                    <div>
                      <strong>Rent out</strong>
                      <span>Earn daily rent based on value &amp; condition</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={listingType === 'donate'}
                    className={listingType === 'donate' ? 'active' : ''}
                    onClick={() => {
                      setListingType('donate')
                      if (!category) setCategory('other')
                    }}
                  >
                    <i className="listing-type-radio" aria-hidden="true" />
                    <div>
                      <strong>Donate for free (₹0)</strong>
                      <span>Books, clothes, toys · Admin validated</span>
                    </div>
                  </button>
                </div>

                <div className="listing-step-divider">
                  <span>Choose a category</span>
                </div>

                <div className="category-choice-grid">
                  {categories.map((item) => (
                    <button
                      type="button"
                      key={item.slug}
                      className={category === item.slug ? 'category-choice active' : 'category-choice'}
                      onClick={() => chooseCategory(item.slug)}
                    >
                      <span className={`category-choice-icon category-choice-${item.accent}`}>
                        <CategoryIcon icon={item.icon} size={25} />
                      </span>
                      <strong>{item.name}</strong>
                      <p>{item.tagline}</p>
                      <span className="category-choice-meta">
                        From {formatINR(item.startingAt)}/day
                      </span>
                      <span className="choice-check"><Check size={13} /></span>
                    </button>
                  ))}
                </div>

                <div className="form-note">
                  <Info size={16} />
                  <p><strong>Easy to hand over:</strong> Toys, games, DIY tools and everyday essentials (kitchen appliances, party speakers, travel gear) work best for quick neighbourly handovers.</p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="form-step">
                <div className="form-step-head">
                  <span className="step-kicker">Step 2 of 3</span>
                  <h2>Tell neighbours about it.</h2>
                  <p>Paste an Amazon or Flipkart link to auto-fill, or enter the details manually.</p>
                </div>

                <div className="link-import-card">
                  <div className="link-import-head">
                    <span><Link2 size={15} /> Quick fill by item name or Amazon/Flipkart link (optional)</span>
                    <small>Auto-fills title, description, what&apos;s included &amp; photo</small>
                  </div>
                  <div className="link-import-row">
                    <input
                      type="text"
                      value={productUrl}
                      onChange={(event) => setProductUrl(event.target.value)}
                      placeholder="e.g. Catan board game, Atomic Habits, or paste an Amazon / Flipkart link"
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          fetchFromProductLink()
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={fetchFromProductLink}
                      disabled={!productUrl.trim() || fetchingLink}
                    >
                      {fetchingLink ? (
                        <><LoaderCircle size={15} className="spin" /> Fetching…</>
                      ) : (
                        <><Sparkles size={15} /> Auto-fill</>
                      )}
                    </button>
                  </div>
                  {linkNote && <p className="link-import-note">{linkNote}</p>}
                </div>

                <div className="form-group-label">Item details</div>
                <div className="form-grid">
                  <label className="field field-full">
                    <span>Listing title</span>
                    <input
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      placeholder={
                        category === 'diy-tools'
                          ? 'e.g. Bosch cordless drill + bits'
                          : category === 'board-games'
                            ? 'e.g. Catan family edition'
                            : category === 'other'
                              ? 'e.g. JBL party speaker or air fryer'
                              : category === 'books'
                                ? 'e.g. Atomic Habits or Harry Potter box set'
                                : 'e.g. Wooden train set'
                      }
                      maxLength={70}
                    />
                    <em>{title.length}/70</em>
                  </label>
                  <label className="field field-full">
                    <span>What&apos;s included (optional)</span>
                    <input
                      value={includes}
                      onChange={(event) => setIncludes(event.target.value)}
                      placeholder="e.g. Complete box with 42 pieces, carry bag & instruction manual"
                      maxLength={120}
                    />
                  </label>
                  <label className="field field-full">
                    <span>Description (min 4 characters)</span>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="What's included, condition, or pickup notes."
                      maxLength={500}
                    />
                    <em>{description.length}/500</em>
                  </label>
                  <label className="field field-full">
                    <span>Condition (required)</span>
                    <select
                      value={condition}
                      onChange={(event) => setCondition(event.target.value)}
                      required
                    >
                      <option value="">Select item condition…</option>
                      {conditions.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                    {!condition && (
                      <small style={{ color: 'var(--muted)' }}>
                        Choose the item&apos;s current condition to calculate its replacement value &amp; recommended rent.
                      </small>
                    )}
                  </label>
                </div>

                <div className="photo-upload-block">
                  <div className="photo-upload-head">
                    <div>
                      <span>Photo</span>
                      <small>One clear, well-lit photo helps most.</small>
                    </div>
                    {image && (
                      <button type="button" className="remove-photo" onClick={() => { setImage(''); setUploadedName('') }}>
                        <X size={13} /> Remove
                      </button>
                    )}
                  </div>

                  <div className="photo-upload-row">
                    <div className="photo-preview">
                      <img src={previewImage} alt="Listing preview" />
                      {!image && <span>Sample photo</span>}
                    </div>
                    <div className="photo-controls">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFile}
                        hidden
                      />
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                      >
                        {uploading ? <><LoaderCircle size={16} className="spin" /> Optimising…</> : <><Upload size={16} /> Upload a photo</>}
                      </button>
                      <span className="photo-hint">
                        {uploadedName ? <><Camera size={13} /> {uploadedName}</> : 'JPG or PNG, up to 8 MB. Cropped to fit.'}
                      </span>
                    </div>
                  </div>

                  {category && (
                    <div className="sample-photos">
                      <span>Or use a sample photo</span>
                      <div>
                        {samplePhotos[category].map((photo) => (
                          <button
                            type="button"
                            key={photo}
                            className={image === photo ? 'active' : ''}
                            onClick={() => { setImage(photo); setUploadedName('') }}
                          >
                            <img src={photo} alt="" />
                            {image === photo && <span><Check size={12} /></span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="form-group-label form-group-label-spaced">Lender &amp; pickup details</div>
                {!accountUser && (
                  <div className="edit-booked-notice" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <span>Sign in first so your name and mobile number are filled in automatically.</span>
                    <Link to="/dashboard?next=/list" className="button button-primary" style={{ padding: '7px 14px', fontSize: 13 }}>
                      Sign in
                    </Link>
                  </div>
                )}
                <div className="form-grid">
                  <label className="field">
                    <span>Your name (from account)</span>
                    <input
                      value={ownerName}
                      placeholder="Sign in to auto-fill"
                      readOnly
                      disabled
                      className="field-locked"
                    />
                  </label>
                  <label className="field">
                    <span>Mobile number (from account)</span>
                    <div className="phone-field">
                      <span>+91</span>
                      <input
                        value={ownerPhone}
                        placeholder="Sign in to auto-fill"
                        readOnly
                        disabled
                        className="field-locked"
                      />
                    </div>
                  </label>
                  <label className="field">
                    <span>Society</span>
                    <select
                      value={selectedSocietySlug}
                      onChange={(event) => setSelectedSocietySlug(event.target.value)}
                    >
                      {societies.map((society) => (
                        <option key={society.slug} value={society.slug}>
                          {society.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Pickup in {listingSociety.name}</span>
                    <select value={area} onChange={(event) => setArea(event.target.value)}>
                      {areas.map((item) => <option key={item}>{item}</option>)}
                    </select>
                  </label>
                </div>

                {error && <p className="form-error" role="alert">{error}</p>}
              </div>
            )}

            {step === 3 && (
              <div className="form-step">
                <div className="form-step-head">
                  <span className="step-kicker">Step 3 of 3</span>
                  <h2>{listingType === 'donate' ? 'Review & submit donation.' : 'Set your rental pricing.'}</h2>
                  <p>
                    {listingType === 'donate'
                      ? 'Donations are ₹0 and go through a quick admin validation before appearing on the site.'
                      : 'We’ve suggested fair neighbourhood rates for you — tweak any number below before publishing.'}
                  </p>
                </div>

                {listingType === 'donate' ? (
                  <div className="price-setter">
                    <div className="price-setter-display">
                      <span>Community donation</span>
                      <strong>Free<em> (₹0)</em></strong>
                    </div>
                    <p className="publish-fineprint">
                      <ShieldCheck size={14} /> Our admin team validates donated books, clothes, toys &amp; essentials before publishing them live.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mrp-optional-card">
                      <label className="field field-full">
                        <span>Retail price / MRP (₹, optional)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={mrpInput}
                          onChange={(event) => {
                            const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                            setMrpInput(digits)
                            setMrpFromLink(false)
                            if (digits) {
                              const parsed = Number(digits)
                              if (Number.isFinite(parsed) && parsed > 0) {
                                setMrp(parsed)
                              }
                            }
                          }}
                          placeholder="e.g. 2200"
                        />
                        <small>
                          {mrpFromLink
                            ? 'Fetched from your link — edit anytime to refresh recommendations.'
                            : 'Optional: share roughly what this costs new to fine-tune our recommendations.'}
                        </small>
                      </label>
                    </div>

                    <div className="pricing-table-card">
                      <div className="pricing-table-head">
                        <span>Rental &amp; security deposit</span>
                        <button
                          type="button"
                          className="text-link"
                          style={{ fontSize: 12 }}
                          onClick={() => {
                            setPrice(crvPricing.recommendedDaily)
                            setThreeDayPrice(recommendedThreeDay)
                            setWeeklyPrice(crvPricing.weeklyRate)
                            setMonthlyPrice(crvPricing.monthlyRate)
                            setDeposit(crvPricing.recommendedDeposit)
                            setThreeDayDeposit(recommendedThreeDayDeposit)
                            setWeeklyDeposit(recommendedWeeklyDeposit)
                            setMonthlyDeposit(recommendedMonthlyDeposit)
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
                                  value={price === 0 ? '' : String(price)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    const next = digits ? Number(digits) : 0
                                    setPrice(next)
                                    if (next > 0) {
                                      setThreeDayPrice(Math.round((next * 2.5) / 10) * 10)
                                      setWeeklyPrice(Math.round((next * 3.5) / 10) * 10)
                                      setMonthlyPrice(Math.round((next * 9) / 10) * 10)
                                    }
                                  }}
                                  placeholder="0"
                                  aria-label="Daily rental price"
                                />
                              </div>
                              {price !== crvPricing.recommendedDaily && (
                                <small className="rec-hint">Recommended: {formatINR(crvPricing.recommendedDaily)}</small>
                              )}
                            </td>
                            <td>
                              <div className="table-price-input">
                                <span>₹</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={deposit === 0 ? '' : String(deposit)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setDeposit(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="Daily security deposit"
                                />
                              </div>
                              {deposit !== crvPricing.recommendedDeposit && (
                                <small className="rec-hint">Recommended: {formatINR(crvPricing.recommendedDeposit)}</small>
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
                                  value={threeDayPrice === 0 ? '' : String(threeDayPrice)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setThreeDayPrice(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="3-day rental price"
                                />
                              </div>
                              {threeDayPrice !== recommendedThreeDay && (
                                <small className="rec-hint">Recommended: {formatINR(recommendedThreeDay)}</small>
                              )}
                            </td>
                            <td>
                              <div className="table-price-input">
                                <span>₹</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={threeDayDeposit === 0 ? '' : String(threeDayDeposit)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setThreeDayDeposit(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="3-day security deposit"
                                />
                              </div>
                              {threeDayDeposit !== recommendedThreeDayDeposit && (
                                <small className="rec-hint">Recommended: {formatINR(recommendedThreeDayDeposit)}</small>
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
                                  value={weeklyPrice === 0 ? '' : String(weeklyPrice)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setWeeklyPrice(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="Weekly rental price"
                                />
                              </div>
                              {weeklyPrice !== crvPricing.weeklyRate && (
                                <small className="rec-hint">Recommended: {formatINR(crvPricing.weeklyRate)}</small>
                              )}
                            </td>
                            <td>
                              <div className="table-price-input">
                                <span>₹</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={weeklyDeposit === 0 ? '' : String(weeklyDeposit)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setWeeklyDeposit(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="Weekly security deposit"
                                />
                              </div>
                              {weeklyDeposit !== recommendedWeeklyDeposit && (
                                <small className="rec-hint">Recommended: {formatINR(recommendedWeeklyDeposit)}</small>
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
                                  value={monthlyPrice === 0 ? '' : String(monthlyPrice)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setMonthlyPrice(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="Monthly rental price"
                                />
                              </div>
                              {monthlyPrice !== crvPricing.monthlyRate && (
                                <small className="rec-hint">Recommended: {formatINR(crvPricing.monthlyRate)}</small>
                              )}
                            </td>
                            <td>
                              <div className="table-price-input">
                                <span>₹</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={monthlyDeposit === 0 ? '' : String(monthlyDeposit)}
                                  onChange={(event) => {
                                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6)
                                    setMonthlyDeposit(digits ? Number(digits) : 0)
                                  }}
                                  placeholder="0"
                                  aria-label="Monthly security deposit"
                                />
                              </div>
                              {monthlyDeposit !== recommendedMonthlyDeposit && (
                                <small className="rec-hint">Recommended: {formatINR(recommendedMonthlyDeposit)}</small>
                              )}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {price > Math.round(crvPricing.recommendedDaily * 1.25) && (
                        <p className="price-nudge">
                          <Info size={14} /> Items priced near <strong>{formatINR(crvPricing.recommendedDaily)}/day</strong> get rented 2× faster.
                        </p>
                      )}
                    </div>

                    <div className="earnings-delight-banner">
                      <span className="earnings-delight-icon" aria-hidden="true">
                        <Sparkles size={22} />
                      </span>
                      <div className="earnings-delight-copy">
                        <span className="earnings-delight-kicker">This listing&apos;s earning potential (after 10% fee)</span>
                        <strong>This listing could earn up to {formatINR(Math.round(monthlyPrice * 0.9))}/month</strong>
                      </div>
                    </div>
                  </>
                )}

                <div className="availability-card">
                  <label className="availability-toggle availability-toggle-inline">
                    <div>
                      <strong>Available from today</strong>
                      <small>Neighbours can book pickup dates right away.</small>
                    </div>
                    <input
                      type="checkbox"
                      checked={availability}
                      onChange={(event) => {
                        const checked = event.target.checked
                        setAvailability(checked)
                        if (checked) setAvailableFrom(todayIso)
                      }}
                    />
                    <span className="toggle-switch"><i /></span>
                  </label>
                  <div className="rent-sheet-dates">
                    <label className="rent-sheet-date-box">
                      <span className="rent-sheet-date-label">
                        <span>AVAILABLE FROM</span>
                        <CalendarDays size={14} aria-hidden="true" />
                      </span>
                      <input
                        type="date"
                        min={todayIso}
                        value={availableFrom}
                        onChange={(event) => {
                          const next = event.target.value
                          setAvailableFrom(next)
                          setAvailability(next === todayIso)
                          if (availableTo && next && availableTo < next) setAvailableTo(next)
                        }}
                      />
                    </label>
                    <label className="rent-sheet-date-box">
                      <span className="rent-sheet-date-label">
                        <span>UNTIL (OPTIONAL)</span>
                        <CalendarDays size={14} aria-hidden="true" />
                      </span>
                      <input
                        type="date"
                        min={availableFrom || todayIso}
                        value={availableTo}
                        onChange={(event) => setAvailableTo(event.target.value)}
                      />
                    </label>
                  </div>
                </div>

                <label className="agreement publish-agreement">
                  <input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} />
                  <span className="fake-check"><Check size={12} /></span>
                  <span>
                    {listingType === 'donate'
                      ? "I own this item, it's clean and usable, and I'm happy to donate it once approved by the admin."
                      : "I own this item, it's in the condition described, and I agree to the prefixed lender rate and 10% success fee."}
                  </span>
                </label>

                <div className="publish-actions">
                  <button
                    type="button"
                    className="button button-primary button-lg"
                    onClick={publish}
                    disabled={!canContinue || publishing}
                  >
                    {publishing ? (
                      <><LoaderCircle size={18} className="spin" /> Submitting…</>
                    ) : (
                      <>{listingType === 'donate' ? 'Submit donation for verification' : 'Submit listing for verification'} <ArrowUpRight size={18} /></>
                    )}
                  </button>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
                <p className="publish-fineprint">
                  <ShieldCheck size={13} /> Free to publish. We collect payment, deposit and payout for you.
                </p>
              </div>
            )}

            <div className="form-nav">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => (step === 1 ? navigate('/') : setStep((value) => value - 1))}
              >
                <ArrowLeft size={16} /> {step === 1 ? 'Cancel' : 'Back'}
              </button>
              {step < 3 && (
                <button
                  type="button"
                  className="button button-primary"
                  disabled={!canContinue}
                  onClick={() => setStep((value) => value + 1)}
                >
                  Continue <ArrowRight size={17} />
                </button>
              )}
            </div>
          </div>

          <aside className="list-side">
            <div className="preview-panel">
              <div className="preview-panel-head">
                <span><Sparkles size={14} /> Live preview</span>
                <em>How neighbours will see it</em>
              </div>
              <ListingCard listing={previewListing} compact />
            </div>

            {step === 2 && (
              <div className="host-tip">
                <span className="eyebrow eyebrow-light">Lender tip</span>
                <p>“A photo against a plain wall gets twice the clicks. It takes 10 seconds.”</p>
                <span>— The RentHood team</span>
              </div>
            )}
          </aside>
        </div>

        <div className="list-bottom-note">
          <div>
            <span className="eyebrow">What happens next</span>
            <h2>From shelf to booked, simply.</h2>
          </div>
          <div className="next-steps">
            <div><span>01</span><p><strong>We review it</strong>Most listings go live within an hour.</p></div>
            <div><span>02</span><p><strong>Neighbours book</strong>You get a WhatsApp message for every request.</p></div>
            <div><span>03</span><p><strong>You get paid</strong>Payouts land in your bank after handover.</p></div>
          </div>
        </div>
      </div>
    </main>
  )
}
