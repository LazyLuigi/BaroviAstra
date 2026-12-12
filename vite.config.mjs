import { existsSync } from 'node:fs'

// The portable edition can include a private illustration. A source
// checkout draws the navigation chart directly from the terrain.
export default {
  define: {
    'import.meta.env.BAROVIA_PARCHMENT': existsSync(new URL('./public/map.webp', import.meta.url))
  }
}
