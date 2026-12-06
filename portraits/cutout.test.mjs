import assert from 'node:assert/strict'
import test from 'node:test'
import { headMask } from './cutout.mjs'

const size = 256
const face = {
  x: 80, y: 65, w: 96, h: 115,
  points: [[108, 102], [149, 102], [129, 125], [114, 150], [144, 149]],
}

function portraitLogits() {
  const values = new Float32Array(size * size * 6).fill(-10)
  for (let p = 0; p < values.length; p += 6) values[p] = 0
  function paint(classId, matches) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!matches(x, y)) continue
        const p = (y * size + x) * 6
        values.fill(-10, p, p + 6)
        values[p + classId] = 10
      }
    }
  }
  paint(3, (x, y) => ((x - 128) / 50) ** 2 + ((y - 110) / 69) ** 2 <= 1)
  return { values, paint }
}

test('jaw envelope tapers even when skin predictions extend into the neck', () => {
  const { values, paint } = portraitLogits()
  paint(3, (x, y) => x >= 100 && x <= 156 && y >= 170 && y <= 220)
  const crop = headMask(values, face)
  assert.ok(crop)
  assert.equal(crop.head[189 * size + 108], 1)
  assert.equal(crop.head[198 * size + 108], 0)
  assert.equal(crop.head[198 * size + 128], 1)
  assert.equal(crop.head[205 * size + 128], 0)
})

test('glasses remain connected while lower accessories and clothing stay outside the head', () => {
  const { values, paint } = portraitLogits()
  paint(5, (x, y) => x >= 91 && x <= 165 && y >= 94 && y <= 108)
  paint(5, (x, y) => x >= 151 && x <= 163 && y >= 130 && y <= 138)
  paint(4, (x, y) => x >= 162 && x <= 190 && y >= 139 && y <= 183)
  const crop = headMask(values, face)
  assert.ok(crop)
  assert.equal(crop.head[100 * size + 91], 1)
  assert.equal(crop.head[133 * size + 153], 0)
  assert.equal(crop.head[145 * size + 163], 0)
})

test('hands and microphones covering the chin reject the entire cutout', () => {
  for (const classId of [2, 5]) {
    const { values, paint } = portraitLogits()
    paint(classId, (x, y) => x >= 113 && x <= 146 && y >= 157 && y <= 177)
    assert.equal(headMask(values, face), null)
  }
})

test('a microphone across one corner of the mouth rejects a cropped silhouette', () => {
  const { values, paint } = portraitLogits()
  paint(5, (x, y) => x >= 108 && x <= 112 && y >= 140 && y <= 157)
  assert.equal(headMask(values, face), null)
})
