import type { ReactNode } from 'react'

/** Ícones próprios, traço uniforme 1.8, grelha 24 — um só sistema. */
function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const IconHome = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="m3 10.5 9-7.5 9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
    <path d="M9.5 21v-6h5v6" />
  </Icon>
)
export const IconCalendar = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="5" width="18" height="16" rx="2.5" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </Icon>
)
export const IconTarget = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </Icon>
)
export const IconSettings = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
  </Icon>
)
export const IconChart = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 20V10M10 20V4M16 20v-8M21 20H3" />
  </Icon>
)
export const IconWallet = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2" />
    <path d="M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z" />
    <circle cx="16.5" cy="14.5" r="1" fill="currentColor" stroke="none" />
  </Icon>
)
export const IconSwap = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 7h13M13.5 3.5 17 7l-3.5 3.5M20 17H7M10.5 13.5 7 17l3.5 3.5" />
  </Icon>
)
export const IconCard = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
    <path d="M2.5 10h19M6 15h4" />
  </Icon>
)
export const IconHelp = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9.2" />
    <path d="M9.4 9.2A2.8 2.8 0 0 1 12 7.6c1.5 0 2.7 1.1 2.7 2.5 0 1.9-2.7 2.1-2.7 3.9" />
    <circle cx="12" cy="17.4" r="1" fill="currentColor" stroke="none" />
  </Icon>
)
export const IconShield = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 3l7 2.6v5.6c0 4.6-3 7.7-7 9.3-4-1.6-7-4.7-7-9.3V5.6L12 3Z" />
    <path d="m9 11.8 2.2 2.2L15.4 9.8" />
  </Icon>
)
export const IconChevron = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
)
export const IconMenu = ({ size = 22 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
)
export const IconClose = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)
export const IconSignOut = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="m16 17 5-5-5-5M21 12H9" />
  </Icon>
)
export const IconSync = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v4h-4" />
  </Icon>
)
export const IconDownload = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 3v11M7.5 10 12 14.5 16.5 10M4 19h16" />
  </Icon>
)
export const IconUser = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
  </Icon>
)
export const IconInfo = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9.2" />
    <path d="M12 11v5" />
    <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none" />
  </Icon>
)
export const IconSearch = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20.5 20.5-4.6-4.6" />
  </Icon>
)
export const IconPlus = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)
export const IconArrowUpRight = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M7 17 17 7M9 7h8v8" />
  </Icon>
)
export const IconCheck = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <path d="m4.5 12.5 5 5 10-11" />
  </Icon>
)
export const IconClock = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Icon>
)
export const IconSpark = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 3c.7 4.8 2.4 6.9 7 8-4.6 1.1-6.3 3.2-7 8-.7-4.8-2.4-6.9-7-8 4.6-1.1 6.3-3.2 7-8Z" />
  </Icon>
)
