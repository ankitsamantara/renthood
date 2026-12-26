import { Link } from 'react-router-dom'
import { ExternalLink, Heart, MapPin, Star } from 'lucide-react'
import type { Listing } from '../types'
import {
  categoryBySlug,
  cn,
  formatINR,
  googleMapsEmbedUrl,
  googleMapsLink,
  societyBySlug,
} from '../lib'
import { useApp } from '../store'

export function ListingCard({ listing, compact = false }: { listing: Listing; compact?: boolean }) {
  const { wishlist, toggleWishlist } = useApp()
  const saved = wishlist.includes(listing.id)
  const category = categoryBySlug[listing.category]
  const listingSociety = societyBySlug[listing.societyId]
  const distanceLabel =
    listing.distanceKm === 0 ? '< 0.1 km away' : `${listing.distanceKm} km away`

  return (
    <article className={cn('listing-card', compact && 'listing-card-compact')}>
      <div className="listing-card-media">
        <Link to={`/item/${listing.id}`} aria-label={`View ${listing.title}`}>
          <img src={listing.image} alt={listing.title} loading="lazy" />
        </Link>
        <div className="listing-card-badges">
          {listing.badge && !listing.isUserListing && <span className="listing-badge">{listing.badge}</span>}
          {listing.isUserListing && <span className="listing-badge listing-badge-own">Verified resident</span>}
        </div>
        <button
          type="button"
          className={cn('heart-button', saved && 'is-saved')}
          aria-label={saved ? `Remove ${listing.title} from saved items` : `Save ${listing.title}`}
          aria-pressed={saved}
          onClick={() => toggleWishlist(listing.id)}
        >
          <Heart size={17} fill={saved ? 'currentColor' : 'none'} />
        </button>
        <span className="listing-distance">
          <MapPin size={12} /> {distanceLabel}
        </span>
      </div>

      <div className="listing-card-body">
        <div className="listing-card-eyebrow">
          <span>{category.name}</span>
          <span className="rating-inline">
            <Star size={12} fill="currentColor" /> {listing.rating.toFixed(1)}
            <em>({listing.reviewCount})</em>
          </span>
        </div>
        <Link to={`/item/${listing.id}`} className="listing-title-link">
          <h3>{listing.title}</h3>
        </Link>
        <p className="listing-subtitle">{listing.subtitle}</p>

        {listingSociety && (
          <div className="listing-card-location-row">
            <span>
              <MapPin size={12} /> <strong>{listingSociety.name}</strong> · {listing.location}
            </span>
            <a
              href={googleMapsLink(listingSociety, listing.location)}
              target="_blank"
              rel="noreferrer"
              className="listing-map-link"
              aria-label={`Open ${listingSociety.name} on Google Maps`}
            >
              Map <ExternalLink size={11} />
            </a>
          </div>
        )}

        {!compact && listingSociety && (
          <div className="listing-card-map">
            <iframe
              title={`Map of ${listingSociety.name}`}
              src={googleMapsEmbedUrl(listingSociety)}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              tabIndex={-1}
            />
          </div>
        )}

        <div className="listing-card-footer">
          <div className="price">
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
          <div className="owner-mini">
            <span className="avatar avatar-small">{listing.owner.initials}</span>
            <span>{listing.owner.name.split(' ')[0]}</span>
          </div>
        </div>
        {listing.availableToday && <span className="available-dot">Available today</span>}
      </div>
    </article>
  )
}
