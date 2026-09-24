import type { ReactNode } from 'react';

const Icon = ({ children, solid = false }: { children: ReactNode; solid?: boolean }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill={solid ? 'currentColor' : 'none'}
    stroke={solid ? 'none' : 'currentColor'}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className="ui-icon"
  >
    {children}
  </svg>
);

const I = {
  Eye: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7S18 5 12 5Zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"
      />
    </Icon>
  ),
  EyeOff: () => (
    <Icon>
      <path d="m3 3 18 18M10.6 5.1 12 5c6 0 10 7 10 7a20 20 0 0 1-3 3.8M6.2 6.2A23 23 0 0 0 2 12s4 7 10 7c1.8 0 3.4-.6 4.8-1.5M9.2 9.2a4 4 0 0 0 5.6 5.6" />
    </Icon>
  ),
  Sun: () => (
    <Icon>
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </Icon>
  ),
  Moon: () => (
    <Icon solid>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />
    </Icon>
  ),
  ChevronUp: () => (
    <Icon>
      <path d="m6 15 6-6 6 6" />
    </Icon>
  ),
  Close: () => (
    <Icon>
      <path d="m6 6 12 12M6 18 18 6" />
    </Icon>
  ),
  ExternalLink: () => (
    <Icon>
      <path d="M14 4h6v6m0-6L10 14M10 4H4v16h16v-6" />
    </Icon>
  ),
  Track: () => (
    <Icon solid>
      <path fillRule="evenodd" d="M2 3h20v2H2Zm0 16h20v2H2ZM2 8h8v8H2Zm11 0h9v8h-9Z" />
    </Icon>
  ),
  Composition: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="m12 2 10 5-10 5L2 7Zm-9 8 9 4.5 9-4.5 1 2-10 5-10-5Zm0 5 9 4.5 9-4.5 1 2-10 5-10-5Z"
      />
    </Icon>
  ),
  Folder: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="M3 4h6l3 3h9a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z"
      />
    </Icon>
  ),
  Monitor: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="M3 3h18a1 1 0 0 1 1 1v13H13v3h4v2H7v-2h4v-3H2V4a1 1 0 0 1 1-1Zm1 2v10h16V5Z"
      />
    </Icon>
  ),
  Robot: () => (
    <Icon>
      <rect x="4" y="7" width="16" height="13" rx="3" />
      <path d="M12 3v4M2 12v4m20-4v4M9 16h6" />
      <circle cx="9" cy="11" r="1" />
      <circle cx="15" cy="11" r="1" />
    </Icon>
  ),
  Plus: () => (
    <Icon>
      <path d="M12 5v14M5 12h14" />
    </Icon>
  ),
  Trash: () => (
    <Icon solid>
      <path fillRule="evenodd" d="M9 2h6l1 3h5v2H3V5h5Zm-4 7h14l-1 12H6Zm3 2v7h2v-7Zm6 0v7h2v-7Z" />
    </Icon>
  ),
  Upload: () => (
    <Icon>
      <path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" />
    </Icon>
  ),
  Download: () => (
    <Icon>
      <path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5" />
    </Icon>
  ),
  Save: () => (
    <Icon solid>
      <path fillRule="evenodd" d="M3 2h15l4 4v16H3Zm4 0v7h10V2Zm0 12v6h11v-6Z" />
    </Icon>
  ),
  Copy: () => (
    <Icon>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" />
    </Icon>
  ),
  Shield: () => (
    <Icon>
      <path d="M12 3 5 6v5c0 4.6 2.8 8 7 10 4.2-2 7-5.4 7-10V6Z" />
      <path d="M9 12h6m-3-3v6" />
    </Icon>
  ),
  LogIn: () => (
    <Icon>
      <path d="M15 4h4v16h-4M10 8l4 4-4 4m4-4H3" />
    </Icon>
  ),
  LogOut: () => (
    <Icon>
      <path d="M9 4H5v16h4m5-12 4 4-4 4m4-4H8" />
    </Icon>
  ),
  Play: () => (
    <Icon solid>
      <path d="m8 5 11 7-11 7Z" />
    </Icon>
  ),
  Stop: () => (
    <Icon solid>
      <rect x="6" y="6" width="12" height="12" rx="1" />
    </Icon>
  ),
  Pause: () => (
    <Icon solid>
      <path fillRule="evenodd" d="M6 4h4v16H6Zm8 0h4v16h-4Z" />
    </Icon>
  ),
  Rewind: () => (
    <Icon solid>
      <path d="M4 5v14m8-14-7 7 7 7Zm8 0-7 7 7 7Z" />
    </Icon>
  ),
  PreviousFrame: () => (
    <Icon solid>
      <path d="M5 5v14m14-14L8 12l11 7Z" />
    </Icon>
  ),
  NextFrame: () => (
    <Icon solid>
      <path d="M19 5v14M5 5l11 7-11 7Z" />
    </Icon>
  ),
  End: () => (
    <Icon solid>
      <path d="M20 5v14M4 5l7 7-7 7Zm8 0 7 7-7 7Z" />
    </Icon>
  ),
  Loop: () => (
    <Icon>
      <path d="m17 3 4 4-4 4M3 11V9a2 2 0 0 1 2-2h16M7 21l-4-4 4-4m14 0v2a2 2 0 0 1-2 2H3" />
    </Icon>
  ),
  Snap: () => (
    <Icon>
      <path d="M5 3v10a7 7 0 0 0 14 0V3h-4v10a3 3 0 0 1-6 0V3ZM5 7h4m6 0h4" />
    </Icon>
  ),
  Text: () => (
    <Icon>
      <path d="M4 7V4h16v3M12 4v16m-4 0h8" />
    </Icon>
  ),
  Img: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm4 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM4 19h16l-5-7-4 5-3-3Z"
      />
    </Icon>
  ),
  Vid: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="M4 5h10a2 2 0 0 1 2 2v3l6-4v12l-6-4v3a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"
      />
    </Icon>
  ),
  Music: () => (
    <Icon solid>
      <path fillRule="evenodd" d="M9 5 21 2v14a4 3 0 1 1-2-2.6V7L11 9v9a4 3 0 1 1-2-2.6Z" />
    </Icon>
  ),
  Gear: () => (
    <Icon solid>
      <path
        fillRule="evenodd"
        d="m10 2-1 3-2 1-3-1-2 4 2 2v2l-2 2 2 4 3-1 2 1 1 3h4l1-3 2-1 3 1 2-4-2-2v-2l2-2-2-4-3 1-2-1-1-3Zm2 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z"
      />
    </Icon>
  ),
  Land: () => (
    <Icon solid>
      <rect x="3" y="6" width="18" height="12" rx="1" />
    </Icon>
  ),
  Port: () => (
    <Icon solid>
      <rect x="6" y="3" width="12" height="18" rx="1" />
    </Icon>
  ),
  Sq: () => (
    <Icon solid>
      <rect x="4" y="4" width="16" height="16" rx="1" />
    </Icon>
  ),
  Zoom: () => (
    <Icon>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6M7 10h6m-3-3v6" />
    </Icon>
  ),
};

export default I;
