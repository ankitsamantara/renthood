import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronDown,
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
import { distanceKmBetween, findNearestSociety, whatsappLink } from '../lib'

export function Header() {
  const { wishlist, accountUser, societies, activeSociety, exchangeRadiusKm, setSociety, notify } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [locationOpen, setLocationOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const locationRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const route = useLocation()

  useEffect(() => {
    setMenuOpen(false)
    setLocationOpen(false)
  }, [route.pathname])

  useEffect(() => {
    if (!menuOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [menuOpen])

  useEffect(() => {
    function closeLocation(event: MouseEvent) {
      if (!locationRef.current?.contains(event.target as Node)) setLocationOpen(false)
    }
    document.addEventListener('mousedown', closeLocation)
    return () => document.removeEventListener('mousedown', closeLocation)
  }, [])

  function chooseSociety(slug: string) {
    setSociety(slug)
    setLocationOpen(false)
    if (route.pathname.startsWith('/browse')) {
      navigate('/browse', { replace: true })
    }
  }

  function detectMyLocation() {
    if (!navigator.geolocation) {
      notify('Location detection is not supported in this browser.', 'info')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        const { society, distanceKm } = findNearestSociety({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
        setSociety(society.slug)
        setLocationOpen(false)
        if (distanceKm <= exchangeRadiusKm) {
          notify(`Located near ${society.name} (${distanceKm} km away) — showing rentals within ${exchangeRadiusKm} km`, 'success')
        } else {
          notify(`Nearest serviceable society is ${society.name} (${distanceKm} km away). Showing its ${exchangeRadiusKm} km zone.`, 'info')
        }
      },
      () => {
        setLocating(false)
        notify('Could not access GPS location — please pick your society from the list.', 'info')
      },
      { enableHighAccuracy: false, timeout: 8000 },
    )
  }

  return (
    <>
      <div className="announcement">
        <div className="container announcement-inner">
          <p>
            <Sparkles size={14} />
            <span>Society Rental Library · {activeSociety.name} · Exchanges within {exchangeRadiusKm} km.</span>
          </p>
          <a
            href={whatsappLink(`Hi RentHood! I am a ${activeSociety.name} resident testing the platform and want to share feedback.`)}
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
            <div className="location-wrap" ref={locationRef}>
              <button
                type="button"
                className="location-button"
                aria-expanded={locationOpen}
                onClick={() => setLocationOpen((open) => !open)}
              >
                <MapPin size={15} />
                <span>{activeSociety.name}</span>
                <ChevronDown size={13} />
              </button>
              {locationOpen && (
                <div className="location-popover">
                  <p className="popover-label">Select your society</p>
                  <button
                    type="button"
                    className="location-detect-btn"
                    onClick={detectMyLocation}
                    disabled={locating}
                  >
                    <LocateFixed size={14} /> {locating ? 'Detecting location…' : 'Use my current location'}
                  </button>
                  {societies.map((society) => {
                    const km = distanceKmBetween(activeSociety, society)
                    const tag =
                      society.slug === activeSociety.slug
                        ? 'Selected'
                        : km <= exchangeRadiusKm
                          ? `${km} km · within ${exchangeRadiusKm} km`
                          : `${km} km`
                    return (
                      <button
                        type="button"
                        key={society.slug}
                        className={society.slug === activeSociety.slug ? 'active' : ''}
                        onClick={() => chooseSociety(society.slug)}
                      >
                        <span>{society.name}</span>
                        <small>{tag}</small>
                      </button>
                    )
                  })}
                  <span className="popover-note">Exchanges allowed within {exchangeRadiusKm} km of your society.</span>
                </div>
              )}
            </div>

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
                <span>Your society</span>
                <strong>{activeSociety.name}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  const index = societies.findIndex((s) => s.slug === activeSociety.slug)
                  const next = societies[(index + 1) % societies.length]
                  chooseSociety(next.slug)
                }}
              >
                Switch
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
