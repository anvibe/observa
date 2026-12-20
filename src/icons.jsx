const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">{children}</svg>
)
export const ICONS = {
  sound: <Icon><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z" /><path d="M15 9.300a4 4 0 0 1 0 5.400M17.600 6.800a7.500 7.500 0 0 1 0 10.400" /></Icon>,
  mute: <Icon><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z" /><path d="m15.500 9.500 5 5m0-5-5 5" /></Icon>,
  full: <Icon><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></Icon>,
  planet: <Icon><circle cx="12" cy="12" r="5" /><path d="M16.400 9.500c2.700-1 4.600-1.200 5-.4.700 1.300-3 4.200-8.300 6.600S2.900 18.900 2.500 17.600c-.3-.8 1-2.300 3.400-4" /></Icon>,
  minus: <Icon><path d="M6 12h12" /></Icon>,
  plus: <Icon><path d="M6 12h12M12 6v12" /></Icon>,
  play: <Icon><path d="M8 6v12l10-6z" fill="currentColor" stroke="none" /></Icon>,
  pause: <Icon><path d="M9 6v12M15 6v12" strokeWidth="2.400" /></Icon>,
  prev: <Icon><path d="m14.500 6-6 6 6 6" /></Icon>,
  dots: <Icon><g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.700" /><circle cx="12" cy="12" r="1.700" /><circle cx="18.500" cy="12" r="1.700" /></g></Icon>,
  settings: <Icon><path d="M4 8h9M18 8h2M4 16h2M11 16h9" /><circle cx="15.500" cy="8" r="2.500" /><circle cx="8.500" cy="16" r="2.500" /></Icon>,
  close: <Icon><path d="m6.500 6.500 11 11m0-11-11 11" /></Icon>,
  next: <Icon><path d="m9.500 6 6 6-6 6" /></Icon>,
}
