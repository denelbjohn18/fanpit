import test from 'node:test'
import assert from 'node:assert/strict'
import { renderPortrait, resolveStageMedia } from './catalog.mjs'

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
  const first = '1'.repeat(22)
  const second = '2'.repeat(22)
  catalog(context, [{ id: 'Q41', label: 'Luna' }, { id: 'Q42', label: 'Luna' }], {
    Q41: singer('Q41', first),
    Q42: singer('Q42', second),
  })
  assert.equal(await resolveStageMedia({ name: 'Luna', spotifyId: null }), null)
  assert.deepEqual(await resolveStageMedia({ name: 'Luna', spotifyId: second }), { subject: 'Q42', spotifyId: second, isBand: false })
  assert.equal(await resolveStageMedia({ name: 'Luna', spotifyId: '3'.repeat(22) }), null)
})

test('verified aliases resolve to a canonical identity, with no fuzzy-name guessing', async context => {
  const spotifyId = '4F7Q5NV6h5TSwCainz8S5A'
  const requests = catalog(context, [
    { id: 'Q23215', label: 'Adele', match: { text: 'Adele Laurie Blue Adkins' } },
    { id: 'Q10', label: 'Adele Laurie Blue Adkins' },
  ], {
    Q23215: singer('Q23215', spotifyId),
    Q10: { id: 'Q10', claims: { P31: [claim({ id: 'Q215380' })] } },
  })
  assert.deepEqual(await resolveStageMedia({ name: 'adele laurie blue adkins', spotifyId: null }), { subject: 'Q23215', spotifyId, isBand: false })
  assert.equal(await resolveStageMedia({ name: 'Adele Laurie Blue', spotifyId: null }), null)
  assert.equal(requests.mock.callCount(), 3)
})

test('a group can resolve by name and an existing subject can gain Spotify metadata without repeating name search', async context => {
  const spotifyId = '4Z8W4fKeB5YxbusRsdQVPb'
  const requests = catalog(context, [{ id: 'Q44190', label: 'Radiohead' }], {
    Q44190: { id: 'Q44190', claims: { P31: [claim({ id: 'Q5741069' })], P1902: [claim(spotifyId)] } },
  })
  const expected = { subject: 'Q44190', spotifyId, isBand: true }
  assert.deepEqual(await resolveStageMedia({ name: 'Radiohead', spotifyId: null }), expected)
  assert.deepEqual(await resolveStageMedia({ name: 'Radiohead', spotifyId: null, subject: expected.subject }), expected)
  assert.equal(requests.mock.callCount(), 3)
})

test('a deprecated group claim does not identify a band', async context => {
  const spotifyId = '1vCWHaC5f2uS3yhpwWbIA6'
  const artist = singer('Q505476', spotifyId)
  artist.claims.P31 = [...human.P31, { ...claim({ id: 'Q215380' }), rank: 'deprecated' }]
  catalog(context, [{ id: artist.id, label: 'Avicii' }], { [artist.id]: artist })
  assert.deepEqual(await resolveStageMedia({ name: 'Avicii', spotifyId: null }), { subject: artist.id, spotifyId, isBand: false })
})

const photo = {
  url: 'https://upload.wikimedia.org/wikipedia/commons/test.jpg',
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Test.jpg',
  size: 200_000, width: 800, height: 1000,
  extmetadata: { Artist: { value: 'Test Author' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0' } },
}

test('a missing or broken thumbnail can use the bounded Commons original', async context => {
  const implementations = [undefined, 'https://thumb.wikimedia.org/test-500.jpg']
  for (const thumburl of implementations) {
    await context.test(thumburl ? 'download failure' : 'missing thumbnail', async child => {
      const originals = []
      child.mock.method(globalThis, 'fetch', async url => {
        if (url.searchParams.get('action') === 'wbgetentities') {
          return Response.json({ entities: { Q41: { claims: { P18: [claim('Test.jpg')] } } } })
        }
        if (url.searchParams.has('titles')) {
          return Response.json({ query: { pages: [{ title: 'File:Test.jpg', imageinfo: [{ ...photo, thumburl }] }] } })
        }
        if (url.searchParams.has('generator')) return Response.json({ query: { pages: [] } })
        if (url.href === thumburl) return new Response(null, { status: 503 })
        originals.push(url.href)
        return new Response(null, { status: 404 })
      })
      assert.equal(await renderPortrait('Q41'), null)
      assert.deepEqual(originals, [photo.url])
    })
  }
})

test('a reviewed head does not use bytes from a different Commons revision', async context => {
  context.mock.method(globalThis, 'fetch', async url => {
    if (url.searchParams.has('titles')) {
      return Response.json({ query: { pages: [{ imageinfo: [{ ...photo, sha1: '18986c446f937722af38bc15b0a30a3491b620a8' }] }] } })
    }
    if (url.searchParams.has('action')) return Response.json({})
    assert.equal(url.href, photo.url)
    return new Response('Different file', { headers: { 'content-type': 'image/jpeg' } })
  })
  assert.equal(await renderPortrait('Q27671080'), null)
})

test('reviewed identities require a matching catalog claim and respect a linked namesake', async context => {
  const kenSpotifyId = '3gBZUcNeVumkeeJ19CY2sX'
  const sombrSpotifyId = '4G9NDjRyZFDlJKMRL8hx3S'
  const namesakeId = '2'.repeat(22)
  const entities = {
    Q114050700: singer('Q114050700', kenSpotifyId),
    Q133444448: singer('Q133444448', sombrSpotifyId),
    Q19667992: singer('Q19667992', namesakeId),
  }
  catalog(context, [{ id: 'Q114050700', label: 'Ken Carson' }, { id: 'Q19667992', label: 'Ken Carson' }], entities)
  assert.deepEqual(await resolveStageMedia({ name: 'Ken Carson', spotifyId: null }),
    { subject: 'Q114050700', spotifyId: kenSpotifyId, isBand: false })
  assert.deepEqual(await resolveStageMedia({ name: 'sombr', spotifyId: null }),
    { subject: 'Q133444448', spotifyId: sombrSpotifyId, isBand: false })
  assert.deepEqual(await resolveStageMedia({ name: 'Ken Carson', spotifyId: namesakeId }),
    { subject: 'Q19667992', spotifyId: namesakeId, isBand: false })
  entities.Q133444448 = singer('Q133444448', namesakeId)
  assert.equal(await resolveStageMedia({ name: 'sombr', spotifyId: null }), null)
})
