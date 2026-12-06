import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePortraitSubject } from './catalog.mjs'

const claim = value => ({ rank: 'normal', mainsnak: { datavalue: { value } } })
const human = { P31: [claim({ id: 'Q5' })] }
const singer = (id, spotify) => ({ id, claims: { ...human, P1902: [claim(spotify)] } })

function catalog(context, search, entities) {
  return context.mock.method(globalThis, 'fetch', async url => {
    if (url.searchParams.get('action') === 'wbsearchentities') return Response.json({ search })
    return Response.json({ entities })
  })
}

test('a linked Spotify ID disambiguates artists with the same catalog name', async context => {
  catalog(context, [{ id: 'Q41', label: 'Luna' }, { id: 'Q42', label: 'Luna' }], {
    Q41: singer('Q41', 'artist-one'),
    Q42: singer('Q42', 'artist-two'),
  })
  assert.equal(await resolvePortraitSubject({ name: 'Luna', spotifyId: null }), null)
  assert.equal(await resolvePortraitSubject({ name: 'Luna', spotifyId: 'artist-two' }), 'Q42')
  assert.equal(await resolvePortraitSubject({ name: 'Luna', spotifyId: 'unknown' }), null)
})

test('verified aliases resolve to a canonical identity, with no fuzzy-name guessing', async context => {
  const requests = catalog(context, [
    { id: 'Q23215', label: 'Adele', match: { text: 'Adele Laurie Blue Adkins' } },
    { id: 'Q10', label: 'Adele Laurie Blue Adkins' },
  ], {
    Q23215: singer('Q23215', 'adele'),
    Q10: { id: 'Q10', claims: { P31: [claim({ id: 'Q215380' })] } },
  })
  assert.equal(await resolvePortraitSubject({ name: 'adele laurie blue adkins', spotifyId: null }), 'Q23215')
  assert.equal(await resolvePortraitSubject({ name: 'Adele Laurie Blue', spotifyId: null }), null)
  assert.equal(requests.mock.callCount(), 3)
})
