import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Heart,
  LocateFixed,
  MapPin,
  Menu,
  Plus,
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
    activeSociety,
    societies,
    setSociety,
    userLocation,
    isOutsideServiceRadius,
    locating,
    detectUserLocation,
    exchangeRadiusKm,
  } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [locMenuOpen, setLocMenuOpen] = useState(false)
  const locWrapRef = useRef<HTMLDivElement>(null)
  const route = useLocation()

  useEffect(() => {
    setMenuOpen(false)
    setLocMenuOpen(false)
  }, [route.pathname])

  useEffect(() => {
    if (!locMenuOpen) return
    function onOutside(event: MouseEvent) {
      if (locWrapRef.current && !locWrapRef.current.contains(event.target as Node)) {
        setLocMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [locMenuOpen])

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
            <span>
              {isOutsideServiceRadius
                ? `You're ${userLocation.label} — browsing rentals in our ${activeSociety.name} cluster.`
                : `Showing verified rentals within ${exchangeRadiusKm} km of your location (${userLocation.label}).`}
            </span>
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
            <Link to="/dashboard?how=1">How it works</Link>
          </nav>

          <div className="header-actions">
            <Link to="/dashboard?tab=saved" className="icon-button saved-button" aria-label="Saved items">
              <Heart size={19} />
              {wishlist.length > 0 && <span className="icon-count">{wishlist.length}</span>}
            </Link>

            <div className="location-picker-wrap" ref={locWrapRef}>
              <button
                type="button"
                className="location-button"
                onClick={() => setLocMenuOpen((open) => !open)}
                disabled={locating}
                aria-expanded={locMenuOpen}
                title="Change society or detect GPS location"
              >
                <LocateFixed size={14} />
                <span>{locating ? 'Locating…' : userLocation.label}</span>
                <ChevronDown size={13} />
              </button>

              {locMenuOpen && (
                <div className="location-popover" role="menu">
                  <button
                    type="button"
                    className="location-popover-gps"
                    onClick={() => {
                      setLocMenuOpen(false)
                      detectUserLocation()
                    }}
                  >
                    <LocateFixed size={15} />
                    <span>Detect my GPS location</span>
                  </button>
                  <div className="location-popover-label">Or pick your society</div>
                  {societies.map((soc) => {
                    const isActive = activeSociety.slug === soc.slug && userLocation.source === 'default'
                    return (
                      <button
                        type="button"
                        key={soc.slug}
                        className={isActive ? 'active' : ''}
                        onClick={() => {
                          setSociety(soc.slug)
                          setLocMenuOpen(false)
                        }}
                      >
                        <MapPin size={14} />
                        <span>{soc.name}</span>
                        {isActive && <Check size={14} className="loc-check" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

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

            <Link to="/list" className="button button-primary header-list-button">
              <Plus size={17} />
              List your item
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
