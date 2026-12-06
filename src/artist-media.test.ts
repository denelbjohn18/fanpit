import test from 'node:test'
import assert from 'node:assert/strict'
import { spotifyStagePath } from './stage-media-picks.ts'

test('uses the selected Spotify tracks on curated stages without an artist link', () => {
  assert.equal(spotifyStagePath({ name: 'Future' }), 'track/0VgkVdmE4gld66l8iyGjgx')
  assert.equal(spotifyStagePath({ name: 'playboi carti' }), 'track/1e1JKLEDKP7hEQzJfNAgPl')
})

test('uses a curated track for the matching linked artist and an artist embed for a namesake', () => {
  assert.equal(spotifyStagePath({ name: 'Drake', spotifyId: '3TVXtAsR1Inumwj472S9r4' }), 'track/1zi7xx7UVEFkmKfv06H8x0')
  assert.equal(spotifyStagePath({ name: 'Ken Carson' }), null)
  assert.equal(spotifyStagePath({ name: 'Ken Carson', spotifyId: '3gBZUcNeVumkeeJ19CY2sX' }), 'track/2c7sRekhMGlj7u1WIIzoQu')
  assert.equal(spotifyStagePath({ name: 'Ken Carson', spotifyId: '6BURJsrwD35kYYZlpMw2Xs' }), 'artist/6BURJsrwD35kYYZlpMw2Xs')
})

test('uses a linked Spotify artist and declines to guess when the stage has no valid ID', () => {
  assert.equal(spotifyStagePath({ name: 'Radiohead', spotifyId: '4Z8W4fKeB5YxbusRsdQVPb' }), 'artist/4Z8W4fKeB5YxbusRsdQVPb')
  assert.equal(spotifyStagePath({ name: 'Radiohead', spotifyId: 'invalid' }), null)
  assert.equal(spotifyStagePath({ name: 'Radiohead' }), null)
})
