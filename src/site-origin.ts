const legacyOrigin = 'https://fan-roll-call.vercel.app'
const productionOrigin = 'https://fanpit-festival.vercel.app'

export function shareOrigin(origin: string): string {
  return origin === legacyOrigin ? productionOrigin : origin
}
