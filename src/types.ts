export interface Artist {
  id: string
  name: string
  count: number
}

export interface Entry {
  id: string
  artistId: string
  artistName: string
  name: string
  percentile: number | null
  rank: number | null
  year: number
  createdAt: string
  avatarIndex?: number
}

export interface Festival {
  name: string | null
  entries: Entry[]
}

export interface Stage {
  artist: Artist
  entries: Entry[]
  nextCursor: string | null
  highlighted: Entry[]
}
