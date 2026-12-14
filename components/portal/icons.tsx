// Thin-stroke icons from the creator portal design (design-reference/creator-portal.html).
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size, ...props }: IconProps) {
  return {
    width: size ?? 18,
    height: size ?? 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  };
}

export const HomeIcon = (p: IconProps) => <svg {...base(p)}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" /></svg>;
export const CampaignIcon = (p: IconProps) => <svg {...base(p)}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>;
export const InviteIcon = (p: IconProps) => <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
export const SubmissionIcon = (p: IconProps) => <svg {...base(p)}><rect x="2" y="6" width="15" height="12" rx="2" /><path d="m17 10 5-3v10l-5-3z" /></svg>;
export const ApprovedIcon = (p: IconProps) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="m9 12 2 2 4-4" /></svg>;
export const EarningsIcon = (p: IconProps) => <svg {...base(p)}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>;
export const RankIcon = (p: IconProps) => <svg {...base(p)}><path d="M18 20V10" /><path d="M12 20V4" /><path d="M6 20v-6" /></svg>;
export const ProfileIcon = (p: IconProps) => <svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" /></svg>;
export const BellIcon = (p: IconProps) => <svg {...base(p)}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
export const SearchIcon = (p: IconProps) => <svg {...base(p)}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>;
export const MoreIcon = (p: IconProps) => <svg {...base(p)}><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></svg>;
export const CloseIcon = (p: IconProps) => <svg {...base({ size: 16, strokeWidth: 2.2, ...p })}><path d="M18 6 6 18M6 6l12 12" /></svg>;
export const PlayIcon = (p: IconProps) => <svg {...base({ size: 16, ...p })} fill="currentColor" stroke="none"><polygon points="6,4 20,12 6,20" /></svg>;
export const CalendarIcon = (p: IconProps) => <svg {...base({ size: 15, ...p })}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>;
export const SparkIcon = (p: IconProps) => <svg {...base({ size: 15, ...p })}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" /></svg>;
export const CopyIcon = (p: IconProps) => <svg {...base({ size: 14, ...p })}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>;
export const CheckIcon = (p: IconProps) => <svg {...base({ size: 14, strokeWidth: 2.5, ...p })}><path d="m5 12 5 5L20 7" /></svg>;
export const TrainingIcon = (p: IconProps) => <svg {...base(p)}><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></svg>;
export const SignOutIcon = (p: IconProps) => <svg {...base({ size: 15, ...p })}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>;
export const MessageIcon = (p: IconProps) => <svg {...base({ size: 15, ...p })}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>;
export const ExternalIcon = (p: IconProps) => <svg {...base({ size: 14, ...p })}><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>;
export const VideoIcon = SubmissionIcon;
export const CardIcon = EarningsIcon;
export const ChartIcon = RankIcon;
