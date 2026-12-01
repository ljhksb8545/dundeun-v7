// 선 아이콘(SVG). 이모지는 쓰지 않는다(B-1).
import type { ReactElement } from "react";

type IconProps = { size?: number; title?: string };

function Svg({ size = 24, title, children }: IconProps & { children: ReactElement | ReactElement[] }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : <></>}
      {children}
    </svg>
  );
}

/** 내 목표: 깃발 */
export const IconGoal = (p: IconProps) => (
  <Svg {...p}><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></Svg>
);
/** 내 종목: 지갑 */
export const IconHoldings = (p: IconProps) => (
  <Svg {...p}><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="14.5" r="1.2" /></Svg>
);
/** 찾아보기: 돋보기 */
export const IconExplore = (p: IconProps) => (
  <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></Svg>
);
/** 설정: 톱니바퀴 */
export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
/** 뒤로 */
export const IconBack = (p: IconProps) => (<Svg {...p}><path d="M15 5l-7 7 7 7" /></Svg>);
/** 닫기 */
export const IconClose = (p: IconProps) => (<Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>);
/** 올리기(엑셀) */
export const IconUpload = (p: IconProps) => (<Svg {...p}><path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></Svg>);
/** 오른쪽 화살표 */
export const IconChevron = (p: IconProps) => (<Svg {...p}><path d="M9 5l7 7-7 7" /></Svg>);
/** 방패(원금 지킴이) */
export const IconShield = (p: IconProps) => (<Svg {...p}><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /></Svg>);
/** 할 일 체크 */
export const IconCheck = (p: IconProps) => (<Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>);
/** 경고 */
export const IconAlert = (p: IconProps) => (<Svg {...p}><path d="M12 4l9 16H3z" /><path d="M12 10v4" /><path d="M12 17.5v.01" /></Svg>);
/** 더하기 */
export const IconPlus = (p: IconProps) => (<Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>);

/** 앱 표시(로고): 둥근 사각형 안 새싹 모양 — 아이콘 PNG와 같은 도형 */
export const LogoMark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#0F5C4D" />
    <path d="M32 50V30" stroke="#F5F6F4" strokeWidth="5" strokeLinecap="round" />
    <path d="M32 33c-9 0-14-6-14-14 9 0 14 6 14 14z" fill="#F2C14E" />
    <path d="M32 30c0-8 5-13 14-13 0 8-5 13-14 13z" fill="#F5F6F4" />
  </svg>
);
