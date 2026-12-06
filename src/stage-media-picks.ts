const stageTracks = new Map([
  ['tylerthecreator', { artistId: '4V8LLVI7PbaPR0K2TGSxFF', trackId: '5hVghJ4KaYES3BFUATCYn0' }],
  ['future', { artistId: '1RyvyyTE3xzB2ZywiAwp0i', trackId: '0VgkVdmE4gld66l8iyGjgx' }],
  ['playboicarti', { artistId: '699OTQXzgjhIYAHMy9RyPD', trackId: '1e1JKLEDKP7hEQzJfNAgPl' }],
  ['sza', { artistId: '7tYKF4w9nC0nq9CsPZTHyP', trackId: '4iZ4pt7kvcaH6Yo8UoZ4s2' }],
  ['menitrust', { artistId: '3zmfs9cQwzJl575W1ZYXeT', trackId: '01TyFEZu6mHbffsVfxgrFn' }],
  ['kaytranada', { artistId: '6qgnBH6iDM91ipVXv28OMu', trackId: '0dFdGPVLs3k0z9ezYWZzUa' }],
])

const linkedTracks = new Map([
  ['3TVXtAsR1Inumwj472S9r4', '1zi7xx7UVEFkmKfv06H8x0'], // Drake
  ['3gBZUcNeVumkeeJ19CY2sX', '2c7sRekhMGlj7u1WIIzoQu'], // Ken Carson
])

function artistKey(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

export function spotifyStagePath(artist: { name: string; spotifyId?: string | null }) {
  const linkedTrack = artist.spotifyId ? linkedTracks.get(artist.spotifyId) : undefined
  if (linkedTrack) return `track/${linkedTrack}`
  const track = stageTracks.get(artistKey(artist.name))
  if (track && (!artist.spotifyId || artist.spotifyId === track.artistId)) return `track/${track.trackId}`
  if (artist.spotifyId && /^[a-z\d]{22}$/i.test(artist.spotifyId)) return `artist/${artist.spotifyId}`
  return null
}
