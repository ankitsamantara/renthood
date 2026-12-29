import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { ListingCard } from '../components/ListingCard'
import { CategoryIcon } from '../components/CategoryIcon'
import { useApp } from '../store'
import { categories, categoryBySlug, formatDateRange, formatINR, toISODate } from '../lib'
import type { CategorySlug } from '../types'

type SortOption = 'recommended' | 'price-low' | 'price-high' | 'rating'

export function Browse() {
  const {
    listings,
    isOutsideServiceRadius,
    bookedRanges,
    activeSociety,
    exchangeRadiusKm,
    detectUserLocation,
    resetToServiceableZone,
  } = useApp()
  const [params, setParams] = useSearchParams()
  const categoryParam = params.get('category') as CategorySlug | null
  const initialQuery = params.get('q') ?? ''
  const [today] = useState(() => toISODate(new Date()))

  const [selectedCategory, setSelectedCategory] = useState<'all' | CategorySlug>(
    categoryParam && categoryBySlug[categoryParam] ? categoryParam : 'all',
  )
  const [pickupDate, setPickupDate] = useState('')
  const [returnDate, setReturnDate] = useState('')
  const [maxDistanceKm, setMaxDistanceKm] = useState(exchangeRadiusKm)
  const [ownSocietyOnly, setOwnSocietyOnly] = useState(false)
  const [query, setQuery] = useState(initialQuery)
  const [maxPrice, setMaxPrice] = useState(1000)
  const [availableToday, setAvailableToday] = useState(false)
  const [sort, setSort] = useState<SortOption>('recommended')
  const [filtersOpen, setFiltersOpen] = useState(false)

  useEffect(() => {
    setSelectedCategory(categoryParam && categoryBySlug[categoryParam] ? categoryParam : 'all')
  }, [categoryParam])

  useEffect(() => {
    setMaxDistanceKm(exchangeRadiusKm)
  }, [exchangeRadiusKm])

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    const rangeStart = pickupDate || ''
    const rangeEnd = returnDate || pickupDate || ''
    const result = listings.filter((listing) => {
      if (selectedCategory !== 'all' && listing.category !== selectedCategory) return false
      if (ownSocietyOnly && listing.societyId !== activeSociety.slug) return false
      if (!isOutsideServiceRadius && listing.distanceKm > maxDistanceKm) return false
      if (listing.pricePerDay > maxPrice) return false
      if (availableToday && !listing.availableToday) return false
      if (rangeStart) {
        if (rangeStart === today && !listing.availableToday) return false
        const hasConflict = bookedRanges.some(
          (b) => b.listingId === listing.id && b.start <= rangeEnd && b.end >= rangeStart,
        )
        if (hasConflict) return false
      }
      if (search) {
        const haystack = `${listing.title} ${listing.subtitle} ${listing.location} ${categoryBySlug[listing.category].name}`.toLowerCase()
        if (!haystack.includes(search)) return false
      }
      return true
    })

    return [...result].sort((a, b) => {
      if (sort === 'price-low') return a.pricePerDay - b.pricePerDay
      if (sort === 'price-high') return b.pricePerDay - a.pricePerDay
      if (sort === 'rating') return b.rating - a.rating
      return a.distanceKm - b.distanceKm || Number(b.availableToday) - Number(a.availableToday) || b.rating - a.rating
    })
  }, [listings, isOutsideServiceRadius, bookedRanges, selectedCategory, pickupDate, returnDate, today, ownSocietyOnly, activeSociety.slug, maxDistanceKm, maxPrice, availableToday, query, sort])

  const activeFilterCount =
    Number(pickupDate !== '') +
    Number(ownSocietyOnly) +
    Number(maxDistanceKm < exchangeRadiusKm) +
    Number(maxPrice < 1000) +
    Number(availableToday)

  function chooseCategory(category: 'all' | CategorySlug) {
    setSelectedCategory(category)
    const next = new URLSearchParams(params)
    if (category === 'all') next.delete('category')
    else next.set('category', category)
    setParams(next, { replace: true })
  }

  function resetFilters() {
    setSelectedCategory('all')
    setPickupDate('')
    setReturnDate('')
    setOwnSocietyOnly(false)
    setMaxDistanceKm(exchangeRadiusKm)
    setQuery('')
    setMaxPrice(1000)
    setAvailableToday(false)
    setSort('recommended')
    setParams({}, { replace: true })
  }

  const activeCategory = selectedCategory === 'all' ? null : categoryBySlug[selectedCategory]

  return (
    <main id="main" className="page-shell browse-page browse-page-compact">
      <div className="container">
        <div className="browse-compact-top">
          <Link to="/" className="back-link">
            <ArrowLeft size={15} /> Back home
          </Link>
          <h1 className="eyebrow section-title-single">
            {filtered.length} {activeCategory ? activeCategory.name : filtered.length === 1 ? 'item' : 'items'}{' '}
            {isOutsideServiceRadius ? `in ${activeSociety.name} cluster` : `within ${maxDistanceKm} km`}
          </h1>
        </div>

        <div className="category-tabs" role="tablist" aria-label="Filter by category">
          <button
            type="button"
            className={selectedCategory === 'all' ? 'active' : ''}
            onClick={() => chooseCategory('all')}
            role="tab"
            aria-selected={selectedCategory === 'all'}
          >
            <Sparkles size={15} /> All finds
            <span>{listings.length}</span>
          </button>
          {categories.map((category) => (
            <button
              type="button"
              key={category.slug}
              className={selectedCategory === category.slug ? 'active' : ''}
              onClick={() => chooseCategory(category.slug)}
              role="tab"
              aria-selected={selectedCategory === category.slug}
            >
              <CategoryIcon icon={category.icon} size={15} /> {category.name}
              <span>{listings.filter((listing) => listing.category === category.slug).length}</span>
            </button>
          ))}
        </div>

        <div className="browse-toolbar">
          <label className="search-input">
            <Search size={18} />
            <input
              type="search"
              placeholder={
                activeCategory
                  ? `Search in ${activeCategory.name}…`
                  : 'Search toys, games, books, drills…'
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </label>

          <button
            type="button"
            className="filter-toggle"
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal size={16} /> Filters
            {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
          </button>

          <label className="sort-select">
            <span>Sort</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as SortOption)}>
              <option value="recommended">Recommended</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
              <option value="rating">Top rated</option>
            </select>
            <ChevronDown size={14} />
          </label>
        </div>

        <div className="browse-layout">
          <aside className={filtersOpen ? 'filters-panel is-open' : 'filters-panel'}>
            <div className="filters-mobile-head">
              <strong>Filters</strong>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters">
                <X size={20} />
              </button>
            </div>

            <div className="filter-block">
              <div className="filter-title">
                <span>Availability dates</span>
                {(pickupDate || returnDate || availableToday) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickupDate('')
                      setReturnDate('')
                      setAvailableToday(false)
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="filter-date-grid">
                <label className="filter-date-field">
                  <span>From</span>
                  <input
                    type="date"
                    min={today}
                    value={pickupDate}
                    onChange={(event) => {
                      const next = event.target.value
                      setPickupDate(next)
                      if (returnDate && next && returnDate < next) setReturnDate(next)
                    }}
                  />
                </label>
                <label className="filter-date-field">
                  <span>To</span>
                  <input
                    type="date"
                    min={pickupDate || today}
                    value={returnDate}
                    onChange={(event) => setReturnDate(event.target.value)}
                  />
                </label>
              </div>
              <label className="filter-check" style={{ marginTop: 12 }}>
                <input
                  type="checkbox"
                  checked={availableToday}
                  onChange={(event) => setAvailableToday(event.target.checked)}
                />
                <span className="fake-check"><Check size={12} /></span>
                Available today
              </label>
            </div>

            <div className="filter-block">
              <div className="filter-title">
                <span>Distance range</span>
                <strong>Up to {maxDistanceKm} km</strong>
              </div>
              <input
                type="range"
                min="0.2"
                max={String(exchangeRadiusKm)}
                step="0.2"
                value={maxDistanceKm}
                onChange={(event) => setMaxDistanceKm(Number(event.target.value))}
                className="filter-range"
                aria-label="Maximum distance in km"
              />
              <div className="range-labels">
                <span>0.2 km</span>
                <span>{exchangeRadiusKm} km</span>
              </div>
              <label className="filter-check" style={{ marginTop: 12 }}>
                <input
                  type="checkbox"
                  checked={ownSocietyOnly}
                  onChange={(event) => setOwnSocietyOnly(event.target.checked)}
                />
                <span className="fake-check"><Check size={12} /></span>
                Own society only ({activeSociety.name})
              </label>
            </div>

            <div className="filter-block">
              <div className="filter-title">
                <span>Max price / day</span>
                <strong>{formatINR(maxPrice)}</strong>
              </div>
              <input
                type="range"
                min="99"
                max="1000"
                step="50"
                value={maxPrice}
                onChange={(event) => setMaxPrice(Number(event.target.value))}
                className="filter-range"
                aria-label="Maximum price per day"
              />
              <div className="range-labels"><span>₹99</span><span>₹1,000+</span></div>
            </div>

            <button type="button" className="button button-primary filters-apply" onClick={() => setFiltersOpen(false)}>
              Show {filtered.length} rentals
            </button>
            <button type="button" className="filter-clear" onClick={resetFilters}>
              <RotateCcw size={13} /> Clear all filters
            </button>
          </aside>

          {filtersOpen && <div className="filters-backdrop" onClick={() => setFiltersOpen(false)} />}

          <div className="browse-results">
            <div className="results-meta">
              <p><strong>{filtered.length}</strong> {filtered.length === 1 ? 'item' : 'items'} within {maxDistanceKm} km</p>
              {pickupDate && (
                <button
                  type="button"
                  className="active-pill"
                  onClick={() => {
                    setPickupDate('')
                    setReturnDate('')
                  }}
                >
                  {formatDateRange(pickupDate, returnDate || pickupDate)} <X size={12} />
                </button>
              )}
              {ownSocietyOnly && (
                <button type="button" className="active-pill" onClick={() => setOwnSocietyOnly(false)}>
                  {activeSociety.name} only <X size={12} />
                </button>
              )}
              {activeFilterCount > 0 && (
                <button type="button" className="clear-inline" onClick={resetFilters}>
                  Clear filters
                </button>
              )}
            </div>

            {filtered.length > 0 ? (
              <div className="listing-grid browse-grid">
                {filtered.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span><Search size={26} /></span>
                <h2>
                  {listings.length === 0
                    ? `No serviceable listings within ${exchangeRadiusKm} km of your GPS yet.`
                    : 'No neighbours match that filter yet.'}
                </h2>
                <p>
                  {listings.length === 0
                    ? `We currently serve Sarjapur societies near ${activeSociety.name}. You can preview the ${activeSociety.name} 1 km zone or refresh your GPS.`
                    : 'Try widening your price range or clearing filters.'}
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {listings.length === 0 ? (
                    <>
                      <button type="button" className="button button-primary" onClick={resetToServiceableZone}>
                        Preview {activeSociety.name} 1 km zone
                      </button>
                      <button type="button" className="button button-outline" onClick={() => detectUserLocation()}>
                        Refresh my GPS
                      </button>
                    </>
                  ) : (
                    <button type="button" className="button button-primary" onClick={resetFilters}>
                      Reset filters
                    </button>
                  )}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </main>
  )
}
