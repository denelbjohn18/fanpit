export interface ArtistPortrait {
  url: string
  sourceUrl: string
  title: string
  author: string
  license: string
  licenseUrl: string
  width: number
  height: number
  crop?: { x: number; y: number; width: number; height: number }
  outline?: string
}

function portrait(
  file: string, source: string, author: string, license: string,
  width: number, height: number, [x, y, right, bottom]: [number, number, number, number], outline: string,
): ArtistPortrait {
  return {
    url: `/portraits/${file}`,
    sourceUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(source)}`,
    title: source.replace(/\.[^.]+$/, ''),
    author,
    license: `CC BY ${license}`,
    licenseUrl: `https://creativecommons.org/licenses/by/${license}/`,
    width,
    height,
    crop: { x: x / width, y: y / height, width: (right - x) / width, height: (bottom - y) / height },
    outline,
  }
}

export const stageMediaPicks: ReadonlyMap<string, { portrait: ArtistPortrait; spotifyTrackId: string }> = new Map([
  ['tylerthecreator', {
    portrait: portrait('tyler-the-creator.png', 'Tyler, The Creator 2012.png', 'Incase', '2.0',
      500, 521, [44, 16, 468, 517],
      'M58 241 C53 203 54 167 56 131 C61 95 88 62 128 41 C171 16 214 14 257 31 C283 39 309 49 328 63 C369 62 421 69 449 88 C482 109 459 135 438 153 C422 165 408 176 395 183 C399 215 407 239 403 261 C406 279 408 289 398 300 C397 329 400 347 393 364 C385 389 366 405 359 427 C350 460 329 491 300 506 C276 518 247 518 224 509 C185 497 150 471 126 438 C108 413 98 390 92 361 C61 356 45 313 46 284 C42 264 48 246 58 241 Z'),
    spotifyTrackId: '5hVghJ4KaYES3BFUATCYn0',
  }],
  ['future', {
    portrait: portrait('future.jpg', 'Future (rapper) 2014 (cropped).JPG', 'The Come Up Show', '2.0',
      500, 666, [140, 82, 390, 314],
      'M183 178 C178 158 186 142 205 123 C228 99 255 86 286 86 C317 86 334 97 350 115 C373 123 392 144 387 167 C386 175 382 183 376 185 C380 205 378 224 372 242 C361 272 341 290 309 295 C273 304 253 282 224 274 C199 269 188 284 170 301 L152 291 C148 277 136 268 140 253 C142 246 150 241 150 234 C140 226 148 212 160 210 C171 207 174 194 183 178 Z'),
    spotifyTrackId: '0VgkVdmE4gld66l8iyGjgx',
  }],
  ['sza', {
    portrait: portrait('sza.jpg', 'KendrickSZASPurs230725-19 - 54683179509 (cropped) (cropped).jpg', 'Raph_PH', '4.0',
      500, 749, [76, 15, 444, 254],
      'M83 208 C91 193 96 173 104 153 C111 129 111 102 123 76 C136 47 160 31 194 23 C222 13 245 15 280 29 C302 26 331 37 350 49 C373 65 385 86 396 105 C406 123 409 151 418 178 C430 196 437 215 444 245 C421 248 399 235 380 228 C360 222 338 218 322 208 C307 198 299 201 287 198 C269 217 251 227 234 223 C218 215 222 199 205 188 C194 184 201 169 189 162 C171 161 159 151 159 139 C153 154 152 166 142 179 C127 190 119 205 102 211 Z'),
    spotifyTrackId: '4iZ4pt7kvcaH6Yo8UoZ4s2',
  }],
  ['menitrust', {
    portrait: portrait('men-i-trust.jpg', 'Emma Proulx of Men I Trust @ El Rey 04 11 2019 (48498295431) (cropped).jpg', 'Justin Higuchi', '2.0',
      500, 666, [97, 27, 340, 246],
      'M131 106 C140 87 152 58 174 48 C194 29 216 29 238 37 C255 32 274 40 287 53 C305 70 310 91 315 111 C319 129 314 149 328 170 C336 184 337 208 324 221 C313 231 296 227 278 224 C264 229 255 233 242 239 C227 242 209 236 195 223 C175 220 170 206 163 191 C157 204 153 221 143 237 L113 240 C117 210 120 190 125 175 C111 168 117 146 121 129 Z'),
    spotifyTrackId: '01TyFEZu6mHbffsVfxgrFn',
  }],
  ['kaytranada', {
    portrait: portrait('kaytranada.jpg', 'Kaytranada 2016 September.jpg', 'The Come Up Show', '2.5',
      500, 680, [123, 24, 369, 337],
      'M179 66 C180 44 197 27 220 27 C254 26 283 42 306 62 C331 81 346 111 351 142 C362 145 361 163 365 175 C375 202 362 223 353 227 C349 246 325 244 315 241 C307 264 291 290 274 305 C253 325 230 335 203 330 C177 324 163 300 154 276 C144 255 146 229 134 222 C123 212 124 193 134 187 C144 183 145 166 146 147 C146 117 154 89 179 66 Z'),
    spotifyTrackId: '0dFdGPVLs3k0z9ezYWZzUa',
  }],
])

export function artistKey(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
}

export function spotifyStagePath(artist: { name: string; spotifyId?: string | null }) {
  const key = artistKey(artist.name)
  const track = key === 'playboicarti' ? '1e1JKLEDKP7hEQzJfNAgPl' : stageMediaPicks.get(key)?.spotifyTrackId
  if (track) return `track/${track}`
  if (artist.spotifyId && /^[a-z\d]{22}$/i.test(artist.spotifyId)) return `artist/${artist.spotifyId}`
  return null
}
