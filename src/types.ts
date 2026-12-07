export interface Artist {
  id: string
  name: string
  count: number
  spotifyId?: string | null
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
  nameLocked?: boolean
  entries: Entry[]
}

export interface Stage {
  artist: Artist
  entries: Entry[]
  nextCursor: string | null
  highlighted: Entry[]
}

export interface PortraitCredit {
  author: string
  title: string
  sourceUrl: string
  license: string
  licenseUrl: string
}

export interface ArtistPortrait extends PortraitCredit {
  url: string
}
