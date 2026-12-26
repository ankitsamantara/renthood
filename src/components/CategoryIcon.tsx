import { Blocks, Dices, Hammer, Package } from 'lucide-react'
import type { Category } from '../types'

export function CategoryIcon({ icon, size = 20 }: { icon: Category['icon']; size?: number }) {
  if (icon === 'dice') return <Dices size={size} />
  if (icon === 'hammer') return <Hammer size={size} />
  if (icon === 'package') return <Package size={size} />
  return <Blocks size={size} />
}
