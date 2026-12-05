import test from 'node:test'
import assert from 'node:assert/strict'
import { loadArtistPortrait } from './artist-media.ts'
import { spotifyStagePath } from './stage-media-picks.ts'

test('uses the selected Spotify tracks on the Future and Playboi Carti stages', () => {
  assert.equal(spotifyStagePath({ name: 'Future' }), 'track/0VgkVdmE4gld66l8iyGjgx')
  assert.equal(spotifyStagePath({ name: 'playboi carti' }), 'track/1e1JKLEDKP7hEQzJfNAgPl')
})

test('uses a linked Spotify artist and declines to guess when the stage has no valid ID', () => {
  assert.equal(spotifyStagePath({ name: 'Radiohead', spotifyId: '4Z8W4fKeB5YxbusRsdQVPb' }), 'artist/4Z8W4fKeB5YxbusRsdQVPb')
  assert.equal(spotifyStagePath({ name: 'Radiohead', spotifyId: 'invalid' }), null)
  assert.equal(spotifyStagePath({ name: 'Radiohead' }), null)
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
