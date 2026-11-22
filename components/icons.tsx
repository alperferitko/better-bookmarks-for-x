import type { ComponentChildren } from 'preact';

// Outline icons drawn for this extension, in the weight X's interface uses.
const Icon = ({ children, filled = false }: { children: ComponentChildren; filled?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    aria-hidden="true"
    fill={filled ? 'currentColor' : 'none'}
    stroke={filled ? 'none' : 'currentColor'}
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {children}
  </svg>
);

export const ReplyIcon = () => (
  <Icon>
    <path d="M12 4c4.7 0 8.5 3.3 8.5 7.4S16.7 18.8 12 18.8c-.9 0-1.8-.1-2.6-.4L5 20.5l1-3.7C4.5 15.4 3.5 13.5 3.5 11.4 3.5 7.3 7.3 4 12 4z" />
  </Icon>
);
export const RepostIcon = () => (
  <Icon>
    <path d="M4.5 8.5 7.5 5.500l3 3M7.5 6v9a2.5 2.5 0 0 0 2.5 2.500h3M19.5 15.500l-3 3-3-3M16.5 18V9A2.5 2.5 0 0 0 14 6.500h-3" />
  </Icon>
);
export const LikeIcon = () => (
  <Icon>
    <path d="M12 20s-7.5-4.4-7.5-9.800A4.2 4.2 0 0 1 12 7.700a4.2 4.2 0 0 1 7.5 2.500C19.5 15.6 12 20 12 20z" />
  </Icon>
);
export const ViewsIcon = () => (
  <Icon>
    <path d="M5 19v-6M10 19V5M15 19v-9M20 19v-4" />
  </Icon>
);
export const BookmarkIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon filled={filled}>
    <path d="M6.5 3.500h11a1 1 0 0 1 1 1V21l-6.5-4.300L5.5 21V4.500a1 1 0 0 1 1-1z" />
  </Icon>
);
export const PinIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon filled={filled}>
    <path d="M9 3.500h6l-.8 6.2 3.3 3.800H6.500l3.3-3.800L9 3.500zM12 13.500V21" stroke="currentColor" stroke-width="1.8" />
  </Icon>
);
export const FolderIcon = () => (
  <Icon>
    <path d="M3.5 6.500a1.5 1.5 0 0 1 1.5-1.500h4.200l2 2.300H19a1.5 1.5 0 0 1 1.5 1.500v8.700a1.5 1.5 0 0 1-1.5 1.500H5a1.5 1.5 0 0 1-1.5-1.500v-11z" />
  </Icon>
);
export const OpenIcon = () => (
  <Icon>
    <path d="M13.5 4.500h6v6M19.5 4.500l-8.5 8.500M10 6.500H6A1.5 1.5 0 0 0 4.5 8v10A1.5 1.5 0 0 0 6 19.500h10a1.5 1.5 0 0 0 1.5-1.500v-4" />
  </Icon>
);
export const GearIcon = () => (
  <Icon filled>
    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.840c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.390-.96c-.22-.08-.47 0-.59.22L2.740 8.870c-.12.21-.08.47.12.61l2.030 1.580c-.05.3-.09.63-.09.94s.02.64.07.94l-2.030 1.580a.49.49 0 0 0-.12.61l1.920 3.320c.12.22.37.29.59.22l2.390-.96c.5.38 1.030.7 1.620.94l.36 2.540c.05.24.24.41.48.41h3.840c.24 0 .44-.17.47-.41l.36-2.540c.59-.24 1.130-.56 1.620-.94l2.390.96c.22.08.47 0 .59-.22l1.920-3.320c.12-.22.07-.47-.12-.61l-2.010-1.580zM12 15.600c-1.980 0-3.600-1.620-3.600-3.600s1.620-3.600 3.600-3.600 3.600 1.620 3.600 3.600-1.620 3.600-3.600 3.600z" />
  </Icon>
);
export const ShareIcon = () => (
  <Icon>
    <path d="M12 3.500v11M12 3.500 8 7.500M12 3.500l4 4M5 13.500V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4.500" />
  </Icon>
);
export const LinkIcon = () => (
  <Icon>
    <path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" />
  </Icon>
);
export const ChevronLeft = () => (
  <Icon>
    <path d="M14.5 6 8.5 12l6 6" />
  </Icon>
);
export const ChevronRight = () => (
  <Icon>
    <path d="M9.5 6l6 6-6 6" />
  </Icon>
);
export const CheckIcon = () => (
  <Icon>
    <path d="M5 12.5 10 17.5 19 7" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);
export const EditIcon = () => (
  <Icon>
    <path d="M4.5 19.500h3.500L19 8.5 15.5 5 4.5 16v3.500z" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon filled>
    <path d="M8 5.200v13.600a.7.7 0 0 0 1.1.600l10.3-6.800a.7.7 0 0 0 0-1.200L9.1 4.600A.7.7 0 0 0 8 5.200z" />
  </Icon>
);
export const PauseIcon = () => (
  <Icon filled>
    <path d="M7 5h3.500v14H7zM13.5 5H17v14h-3.500z" />
  </Icon>
);
export const VolumeIcon = () => (
  <Icon>
    <path d="M4.5 9.500h3l4.5-4v13l-4.5-4h-3v-5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.500a7.7 7.7 0 0 1 0 11" />
  </Icon>
);
export const MutedIcon = () => (
  <Icon>
    <path d="M4.5 9.500h3l4.5-4v13l-4.5-4h-3v-5zM16 9.500l4.5 5M20.5 9.500l-4.5 5" />
  </Icon>
);
export const FullscreenIcon = () => (
  <Icon>
    <path d="M4.5 9.500v-5h5M19.5 9.500v-5h-5M4.5 14.500v5h5M19.5 14.500v5h-5" />
  </Icon>
);

/** The extension's own mark: a bookmark with a plus set into its top right corner. */
export const Logo = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <mask id="bbx-logo-gap">
      <rect width="24" height="24" fill="#fff" />
      <path d="M18 2.500v8M14 6.500h8" stroke="#000" stroke-width="4.600" stroke-linecap="round" fill="none" />
    </mask>
    <path mask="url(#bbx-logo-gap)" fill="currentColor" d="M5.500 4h10A1.500 1.500 0 0 1 17 5.500V21.500l-6.500-4.400L4 21.500V5.500A1.500 1.500 0 0 1 5.500 4z" />
    <path d="M18 2.500v8M14 6.500h8" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" fill="none" />
  </svg>
);
export const ImageIcon = () => (
  <Icon>
    <path d="M4.500 5.500h15v13h-15zM4.500 15.500l4.500-4.500 4 4 2.500-2.500 4 4M15 9.500h.01" />
  </Icon>
);
export const MoreIcon = () => (
  <Icon filled>
    <path d="M3 12a2 2 0 1 1 4 0 2 2 0 0 1-4 0zm7 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0zm7 0a2 2 0 1 1 4 0 2 2 0 0 1-4 0z" />
  </Icon>
);
export const TrashIcon = () => (
  <Icon>
    <path d="M5 7h14M9.500 7V4.500h5V7M7 7l.8 12.500h8.400L17 7M10 10.500v5.500M14 10.500v5.500" />
  </Icon>
);
