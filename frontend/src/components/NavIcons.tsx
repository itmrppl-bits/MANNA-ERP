/** Outline icons for the sidebar: 18px, 1.6 stroke, currentColor. */
import type { ReactNode } from 'react';

const Svg = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

export const PanelIcon = () => <Svg><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></Svg>;
export const SearchNavIcon = () => <Svg><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Svg>;
export const BellNavIcon = () => <Svg><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></Svg>;
export const PinIcon = () => <Svg size={16}><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Z" /><path d="M12 14v6" /></Svg>;
export const KebabIcon = () => <Svg><circle cx="12" cy="5.5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="18.5" r="1.2" /></Svg>;
export const ChevronIcon = () => <Svg size={14}><path d="m9 6 6 6-6 6" /></Svg>;

const MODULE_ICONS: Record<string, ReactNode> = {
  Dashboard: <Svg><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></Svg>,
  Retreading: <Svg><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3.5" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" /></Svg>,
  'Sales – A/R': <Svg><path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2Z" /><path d="M9 8.5h6M9 12h6M9 15.5h3" /></Svg>,
  'Purchasing – A/P': <Svg><path d="M3.5 4.5h2.5l2 11h10l2-8H7" /><circle cx="9.5" cy="19" r="1.3" /><circle cx="16.5" cy="19" r="1.3" /></Svg>,
  'Business Partners': <Svg><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 19.5c.8-3.4 3.4-5.5 6.5-5.5s5.7 2.1 6.5 5.5" /><path d="M15.5 5.2a3.5 3.5 0 0 1 0 6.6M18 14.4c1.8.9 3.1 2.7 3.5 5.1" /></Svg>,
  Banking: <Svg><path d="M3 9.5 12 4l9 5.5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" /></Svg>,
  Inventory: <Svg><path d="m12 3.5 8 4v9l-8 4-8-4v-9Z" /><path d="m4 7.5 8 4 8-4M12 11.5v9" /></Svg>,
  Production: <Svg><path d="M3.5 20.5v-9l5 3v-3l5 3v-3l5 3v-9h2v15Z" /><path d="M3.5 20.5h17" /></Svg>,
  Financials: <Svg><path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3Z" /><path d="M5 16.5a3 3 0 0 1 3-3h11M9 8.5h6" /></Svg>,
  Reports: <Svg><path d="M4 20h16" /><path d="M7 16.5v-5M12 16.5v-9M17 16.5v-3" /></Svg>,
  Administration: <Svg><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></Svg>,
};
/** The icon of a module, by its menu label; a plain folder for anything new. */
export const moduleIcon = (label: string): ReactNode => MODULE_ICONS[label] ?? <Svg><path d="M3.5 6.5h6l2 2h9v10h-17Z" /></Svg>;
