import type { ReactNode } from 'react'
import type { Entry } from './types'

const ink = '#262720'

type Portrait = {
  background: string
  skin: string
  shirt: string
  hairColor: string
  hair: string
  accessory?: ReactNode
}

const portraits: Portrait[] = [
  {
    background: '#ac98e7', skin: '#e4b69d', shirt: '#5d528b', hairColor: ink,
    hair: 'M11 18c-2-9 3-13 8-13 6-2 12 3 11 11l-4-4-2 3-3-4-3 4-3-1-3 6z',
    accessory: <>
      <path d="M8.5 21v-4a11.5 11.5 0 0 1 23 0v4" fill="none" stroke="#ded0ff" strokeWidth="3" />
      <rect x="6" y="17.5" width="6" height="9.5" rx="2.5" fill="#9a83d6" />
      <rect x="28" y="17.5" width="6" height="9.5" rx="2.5" fill="#9a83d6" />
    </>,
  },
  {
    background: '#ebc275', skin: '#ae7355', shirt: '#526955', hairColor: '#3a2a29',
    hair: 'M10 22c-3 0-4-4-2-6-2-3 0-6 3-6-1-3 2-5 5-4 2-4 6-4 8 0 3-1 6 0 6 4 4 0 5 4 3 7 2 3 0 6-3 6l-2-7-3-4-3 2-4-2-3 4-3-1z',
    accessory: <>
      <circle cx="10.5" cy="25.5" r="2.5" fill="none" stroke="#f4da78" strokeWidth="1.6" />
      <circle cx="29.5" cy="25.5" r="2.5" fill="none" stroke="#f4da78" strokeWidth="1.6" />
    </>,
  },
  {
    background: '#9aaf82', skin: '#bc8063', shirt: '#eddb9e', hairColor: ink,
    hair: 'M10 19c-1-5 1-9 3-10l4 2 6-2 7 5-1 5-4-5-7 2-4-1-3 5z',
    accessory: <>
      <path d="M9.5 14.5v-2c0-4.5 4.6-8 10-8 6 0 10 3.3 10.7 8l-11 3z" fill="#607e5d" />
      <path d="M18 14.8c6-3 10.5-4 14-3.3 3.2.7 1.6 2.7-.5 3.3-4.1 1-8.3 1.4-13.5 0z" fill="#a8b67d" />
      <path d="M17 8.6l3-1" fill="none" stroke="#f5edc9" />
    </>,
  },
  {
    background: '#d99d7d', skin: '#e1ae89', shirt: '#435c62', hairColor: '#594335',
    hair: 'M11 20l-1-8 18-2 2 10-3-4-11 1-3-1z',
    accessory: <>
      <path d="M8 13.5l3.8-2.5 2.1-5.4c3.5-2 9.6-2 13.7.2l1.8 5.2 3.1 2.2c1.8 1.6.8 3.7-1.5 3.5-6.8-1.3-15.4-1.1-22.2.2-2 .5-2.6-2.1-.8-3.4z" fill="#f1d89f" />
      <path d="M12 11.2c4.8-1.3 11.1-1.4 17.4 0M13 20c2.5-1.5 5.1-.7 5.7 1.4 1-1.2 1.9-1.2 2.9 0 .5-2.1 3.3-2.9 5.6-1.4M13 20c-1 3.5 1.8 5 4.2 3.8 1-.5 1.7-1.5 1.5-2.4m8.5-1.4c1.1 3.4-1.5 5-4 3.8-1.1-.5-1.8-1.5-1.6-2.4" fill="none" />
    </>,
  },
  {
    background: '#e8a185', skin: '#8e5c48', shirt: '#ebc75e', hairColor: '#37272c',
    hair: 'M10 19c-3-3-1-8 1-10 1-2 3-4 6-3 3-4 8-3 9 1 3-1 6 2 5 5l-1 8-3-4-1-5-3 2-4-1-3 2-2-1-2 6z',
    accessory: <>
      <path d="M9.3 14.4c3-2.8 14.7-4.1 20.6-2.3l.5 3.6c-5.5-1.4-16.1-.3-20.4 2z" fill="#d16759" />
      <path d="M29.9 13.9l4.7.6-1.2 2.5 1.7 2.8-5.4-3.7z" fill="#d16759" />
      <path d="M15 14.6l3-.7" fill="none" stroke="#f7deae" />
    </>,
  },
  {
    background: '#8bcdb9', skin: '#c98966', shirt: '#737195', hairColor: '#422f38',
    hair: 'M10 20c-3-4-2-9 1-11 0-5 5-5 8-4 4-3 9-1 11 4 3 2 2 6 0 9l-3-5-4 2-2-5-2 4-5-1-1 6z',
    accessory: <>
      <path d="M12.5 19l6.5 2c-.2 2.4-1.5 3.2-3.2 2.7-1.8-.5-2.6-2-3.3-4.7zm15 0L21 21c.2 2.4 1.5 3.2 3.2 2.7 1.8-.5 2.6-2 3.3-4.7z" fill="#383b36" />
      <path d="M19 21h2" fill="none" />
    </>,
  },
  {
    background: '#a6bdd9', skin: '#f1c09f', shirt: '#86594c', hairColor: '#9a573e',
    hair: 'M9.6 22C4 15 9 6 15 6c3-3 10-3.4 14 1 4 3 5 9 2 14l-3-2-1-6-4 1-4-4-2 4-3-1-2 4-1 6z',
    accessory: <>
      <path d="M19 21h2" fill="none" />
      <circle cx="16" cy="21" r="3.1" fill="#f1c09f" fillOpacity=".18" />
      <circle cx="24" cy="21" r="3.1" fill="#f1c09f" fillOpacity=".18" />
    </>,
  },
  {
    background: '#8aa9a0', skin: '#966552', shirt: '#e0ae8d', hairColor: '#292824',
    hair: 'M10 22l-1-7 2-2 17-1 2 9-3-1-2-4-10 1-3 4z',
    accessory: <>
      <path d="M9.8 16.8c-2-6.4 2.1-12.9 8.9-13.3 6.1-.3 11 4 11.8 11.4z" fill="#717599" />
      <path d="M9.4 14.2c6.4-1.8 15-2.1 21-1.2l.4 4.2c-6.6-.6-14.5.1-21 1.4z" fill="#a6a4c8" />
      <path d="M12.5 15l.2 2M16 14.4l.2 2m3.5-2.4.2 2m3.4-2.2.2 2m3.3-2 .2 2" fill="none" stroke="#717599" />
    </>,
  },
]

export function FanAvatar({ fan, className }: { fan: Pick<Entry, 'id' | 'avatarIndex'>; className?: string }) {
  const fallback = Array.from(fan.id).reduce((hash, char) => Math.imul(hash, 31) + char.codePointAt(0)!, 0)
  const portrait = portraits[fan.avatarIndex ?? -1] ?? portraits[(fallback >>> 0) % portraits.length]

  return (
    <svg aria-hidden="true" focusable="false" className={className} viewBox="0 0 40 40" width="40" height="40">
      <circle cx="20" cy="20" r="19" fill={portrait.background} stroke={ink} strokeWidth="2" />
      <g stroke={ink} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 33c1.8-3.2 5.9-4.4 9.6-4.9h6.8c4 .5 7.9 1.7 9.6 4.9-3.3 3.3-7.8 5-13 5s-9.7-1.7-13-5z" fill={portrait.shirt} />
        <path d="M16.7 25h6.6v4.9a3.3 3.3 0 0 1-6.6 0z" fill={portrait.skin} />
        <path d="M11.8 18.7c-2.6-1.3-4 1.1-3.3 3.1.5 1.6 1.7 2.2 3 1.8 1 4.5 4.2 6.8 8.5 6.8s7.5-2.3 8.5-6.8c1.3.4 2.5-.2 3-1.8.7-2-.7-4.4-3.3-3.1v-3c0-5.5-3.7-8-8.2-8s-8.2 2.5-8.2 8z" fill={portrait.skin} />
        <path d={portrait.hair} fill={portrait.hairColor} />
        <circle cx="16" cy="21" r="1" fill={ink} stroke="none" />
        <circle cx="24" cy="21" r="1" fill={ink} stroke="none" />
        <path d="M19 23.4h1.5m-2.9 2.4c1.5 1.3 3.2 1.4 4.9-.3" fill="none" />
        {portrait.accessory}
      </g>
    </svg>
  )
}
