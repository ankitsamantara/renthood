import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Sparkles } from 'lucide-react'
import { categories } from '../lib'

export function SearchBar() {
  const navigate = useNavigate()
  const [category, setCategory] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const params = new URLSearchParams()
    if (category) params.set('category', category)
    navigate(`/browse${params.toString() ? `?${params}` : ''}`)
  }

  return (
    <div className="search-wrap">
      <form className="search-card search-card-single" onSubmit={submit}>
        <div className="search-field search-field-category">
          <label htmlFor="search-category">What do you need?</label>
          <div className="search-control">
            <Sparkles size={18} />
            <select
              id="search-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Anything within 1 km</option>
              {categories.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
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
