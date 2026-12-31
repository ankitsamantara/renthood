import { Link } from 'react-router-dom'

export function LogoMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
    >
      <rect width="40" height="40" rx="12" fill="currentColor" />
      <path
        d="M9.5 19.2L20 10.5l10.5 8.7"
        stroke="#F7F2E5"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.8 17.2v10.1a2 2 0 0 0 2 2h10.4a2 2 0 0 0 2-2V17.2"
        stroke="#F7F2E5"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.2 23.4h7.6"
        stroke="#F4C95D"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className={`brand ${light ? 'brand-light' : ''}`} aria-label="RentHood home">
      <LogoMark />
      <span className="brand-word">
        renthood<span className="brand-dot">.</span>
      </span>
    </Link>
  )
}
