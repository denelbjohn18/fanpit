const stageTracks = new Map([
  ['tylerthecreator', '5hVghJ4KaYES3BFUATCYn0'],
  ['future', '0VgkVdmE4gld66l8iyGjgx'],
  ['playboicarti', '1e1JKLEDKP7hEQzJfNAgPl'],
  ['sza', '4iZ4pt7kvcaH6Yo8UoZ4s2'],
  ['menitrust', '01TyFEZu6mHbffsVfxgrFn'],
  ['kaytranada', '0dFdGPVLs3k0z9ezYWZzUa'],
])

function artistKey(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

export function spotifyStagePath(artist: { name: string; spotifyId?: string | null }) {
  const track = stageTracks.get(artistKey(artist.name))
  if (track) return `track/${track}`
  if (artist.spotifyId && /^[a-z\d]{22}$/i.test(artist.spotifyId)) return `artist/${artist.spotifyId}`
  return null
}
