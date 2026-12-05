import test from 'node:test'
import assert from 'node:assert/strict'
import { loadArtistPortrait, loadArtistTrack } from './artist-media.ts'

test('finds a song for the exact artist and uses the official track player', async context => {
  context.mock.method(globalThis, 'fetch', async (input: URL) => {
    if (input.pathname === '/search') return Response.json({ results: [
      { artistId: 2, artistName: 'Radio Head' }, { artistId: 1, artistName: 'Radiohead' },
    ] })
    assert.equal(input.searchParams.get('id'), '1')
    return Response.json({ results: [
      { artistId: 2, artistName: 'Radio Head', trackName: 'Other artist', trackViewUrl: 'https://music.apple.com/us/song/123' },
      { artistId: 1, artistName: 'Radiohead', trackName: 'Wrong host', trackViewUrl: 'https://example.com/us/song/456' },
      { artistId: 1, artistName: 'Radiohead', trackName: 'Creep', trackViewUrl: 'https://music.apple.com/us/album/pablo-honey/1097862703?i=1097862760&uo=4' },
    ] })
  })

  const track = await loadArtistTrack('Radiohead', new AbortController().signal)
  assert.equal(track?.title, 'Creep')
  assert.equal(track.embedUrl, 'https://embed.music.apple.com/us/album/pablo-honey/1097862703?i=1097862760')
})

test('does not guess a licensed portrait for an ambiguous artist title', async context => {
  const fetch = context.mock.method(globalThis, 'fetch', async () => Response.json({ query: { pages: [
    { title: 'Echo', description: 'Reflected sound', pageimage: 'Echo.jpg' },
    { title: 'Echo (band)', description: 'Pop band', pageimage: 'Echo Band.jpg' },
    { title: 'Echo (rapper)', description: 'American rapper', pageimage: 'Echo Rapper.jpg' },
  ] } }))
  assert.equal(await loadArtistPortrait('Echo', new AbortController().signal), null)
  assert.equal(fetch.mock.callCount(), 1)
})
