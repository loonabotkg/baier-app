const PATHS = {
  home: 'M4 11 12 4l8 7v9H4z',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  bookmark: 'M6 4h12v16l-6-4.500L6 20z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.7-3.700 3.600-5.500 7.500-5.500s6.800 1.800 7.500 5.500',
  plus: 'M12 4v16M4 12h16',
  search: 'M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM15.500 15.500 20 20',
  flag: 'M6 21V4M6 4.500h12l-3 4 3 4H6',
  payment: 'M3 6.500h18v11H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 12h.01M18 12h.01',
  message: 'M4 5h16v11H11l-4.500 4v-4H4zM8 9h8M8 12h5',
  pencil: 'M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14 6.500l3.500 3.500',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM17 19a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z',
  receipt: 'M6 3.500l2 1.500 2-1.500 2 1.500 2-1.500 2 1.500 2-1.500V20.500l-2-1.500-2 1.500-2-1.500-2 1.500-2-1.500-2 1.500zM9.500 10h5M9.500 14h5',
  refund: 'M9 5L4.500 9.500 9 14M4.500 9.500H14a5 5 0 0 1 0 10H8',
  cancel: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6',
  sliders: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',
  down: 'M6 9l6 6 6-6',
  back: 'M15 5l-7 7 7 7',
}
export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={(2 * 24) / size}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
