import test from 'node:test'
import assert from 'node:assert/strict'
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
