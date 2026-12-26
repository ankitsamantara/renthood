import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  ArrowUpRight,
  Heart,
  LocateFixed,
  MapPin,
  Menu,
  Plus,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import { Logo } from './Logo'
import { useApp } from '../store'
import { whatsappLink } from '../lib'

export function Header() {
  const {
    wishlist,
    accountUser,
    userLocation,
    locating,
    detectUserLocation,
    exchangeRadiusKm,
  } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const route = useLocation()

  useEffect(() => {
    setMenuOpen(false)
  }, [route.pathname])

  useEffect(() => {
    if (!menuOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [menuOpen])

  return (
    <>
      <div className="announcement">
        <div className="container announcement-inner">
          <p>
            <Sparkles size={14} />
            <span>Showing verified rentals within {exchangeRadiusKm} km of your location ({userLocation.label}).</span>
          </p>
          <a
            href={whatsappLink('Hi RentHood! I am testing the platform and want to share feedback.')}
            target="_blank"
            rel="noreferrer"
          >
            Send feedback <ArrowUpRight size={13} />
          </a>
        </div>
      </div>

      <header className="site-header">
        <div className="container header-inner">
          <Logo />

          <nav className="desktop-nav" aria-label="Primary navigation">
            <NavLink to="/browse">Browse</NavLink>
            <Link to="/#how-it-works">How it works</Link>
            <Link to="/#earn">Earn from your things</Link>
          </nav>

          <div className="header-actions">
            <button
              type="button"
              className="location-button"
              onClick={() => detectUserLocation()}
              disabled={locating}
              title={`Update your current GPS location (${exchangeRadiusKm} km radius)`}
            >
              <LocateFixed size={15} />
              <span>{locating ? 'Locating…' : userLocation.label}</span>
            </button>

            <Link to="/browse" className="icon-button header-search" aria-label="Search items">
              <Search size={19} />
            </Link>

            <Link to="/dashboard?tab=saved" className="icon-button saved-button" aria-label="Saved items">
              <Heart size={19} />
              {wishlist.length > 0 && <span className="icon-count">{wishlist.length}</span>}
            </Link>

            <Link to="/list" className="button button-primary header-list-button">
              <Plus size={17} />
              List an item
            </Link>

            <Link to="/dashboard" className="account-header-btn" aria-label="Your account">
              {accountUser ? (
                <>
                  <span className="avatar avatar-tiny">{accountUser.initials}</span>
                  <span>{accountUser.name.split(' ')[0]}</span>
                </>
              ) : (
                <>
                  <User size={16} />
                  <span>Sign in</span>
                </>
              )}
            </Link>

            <button
              type="button"
              className="icon-button mobile-menu-button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </header>

      {menuOpen && (
        <div className="mobile-drawer">
          <div className="mobile-drawer-inner">
            <p className="mobile-drawer-label">Explore RentHood</p>
            <NavLink to="/" end>
              Home <ArrowUpRight size={18} />
            </NavLink>
            <NavLink to="/browse">
              Browse everything <ArrowUpRight size={18} />
            </NavLink>
            <NavLink to="/list">
              List an item <ArrowUpRight size={18} />
            </NavLink>
            <NavLink to="/dashboard">
              {accountUser ? `My account (${accountUser.name.split(' ')[0]})` : 'Sign in with mobile'} <ArrowUpRight size={18} />
            </NavLink>
            <div className="mobile-drawer-location">
              <MapPin size={17} />
              <div>
                <span>Browsing within {exchangeRadiusKm} km</span>
                <strong>{userLocation.label}</strong>
              </div>
              <button
                type="button"
                onClick={() => detectUserLocation()}
                disabled={locating}
              >
                {locating ? 'Locating…' : 'Use GPS'}
              </button>
            </div>
            <Link to="/list" className="button button-primary mobile-drawer-cta">
              <Plus size={18} /> List something you own
            </Link>
            <p className="mobile-drawer-foot">Toys · Board games · DIY tools</p>
          </div>
        </div>
      )}
    </>
  )
}
