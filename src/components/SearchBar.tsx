import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Sparkles } from 'lucide-react'

const ROTATING_ITEMS = [
  'a cordless drill...',
  'Catan for game night...',
  "a kids' scooter...",
  'a weekend read...',
  'a party speaker...',
]

export function SearchBar() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [itemIndex, setItemIndex] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setItemIndex((current) => (current + 1) % ROTATING_ITEMS.length)
    }, 2600)
    return () => window.clearInterval(timer)
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    navigate(`/browse${params.toString() ? `?${params}` : ''}`)
  }

  return (
    <div className="search-wrap">
      <form className="search-card search-card-single" onSubmit={submit}>
        <div className="search-field search-field-category">
          <label htmlFor="search-query">What do you need?</label>
          <div className="search-control search-control-input">
            <Sparkles size={18} />
            <div className="search-input-stage">
              <input
                id="search-query"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="What do you need to rent?"
                autoComplete="off"
              />
              {!query && (
                <span className="search-rotating-placeholder" aria-hidden="true">
                  <span className="search-static-prefix">Rent&nbsp;</span>
                  <strong key={itemIndex} className="search-rotating-word">
                    {ROTATING_ITEMS[itemIndex]}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <button type="submit" className="search-submit" aria-label="Search listings">
          <Search size={19} />
          <span>Search</span>
        </button>
      </form>
    </div>
  )
}
