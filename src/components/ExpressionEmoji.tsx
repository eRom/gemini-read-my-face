"use client";

import { FAMILY_STYLES, type EmojiMood, type ExpressionFamily } from "@/lib/types";

interface ExpressionEmojiProps {
  mood: EmojiMood;
  family: ExpressionFamily;
  size?: number;
  className?: string;
}

export function ExpressionEmoji({
  mood,
  family,
  size = 38,
  className = "",
}: ExpressionEmojiProps) {
  const fill = FAMILY_STYLES[family]?.color ?? FAMILY_STYLES.rest.color;
  const ink = "#1B1E23";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="19" fill={fill} />
      {renderFaceFeatures(mood, ink)}
    </svg>
  );
}

function renderFaceFeatures(mood: EmojiMood, ink: string) {
  switch (mood) {
    case "wideGrin":
      return (
        <>
          <circle cx="14" cy="15.5" r="2.1" fill={ink} />
          <circle cx="26" cy="15.5" r="2.1" fill={ink} />
          <path
            d="M11.5 22.5C12.8 28.2 27.2 28.2 28.5 22.5Z"
            fill={ink}
            stroke={ink}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M14.2 23.6H25.8" stroke="#FAFAF7" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );
    case "smile":
      return (
        <>
          <circle cx="14" cy="16" r="2.1" fill={ink} />
          <circle cx="26" cy="16" r="2.1" fill={ink} />
          <path
            d="M12.5 23C14.8 27.2 25.2 27.2 27.5 23"
            stroke={ink}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      );
    case "hintSmile":
      return (
        <>
          <circle cx="14" cy="16.5" r="2" fill={ink} />
          <circle cx="26" cy="16.5" r="2" fill={ink} />
          <path
            d="M14.5 24.5C17.5 26.4 23 26.2 26 23.8"
            stroke={ink}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      );
    case "highArch":
      return (
        <>
          <path d="M10.5 11.5C12.5 9.2 15.8 9.2 17.5 11.2" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <path d="M22.8 13.5C24.5 12.6 27 12.6 29 13.4" stroke={ink} strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="14" cy="17.5" r="2.1" fill={ink} />
          <circle cx="26" cy="17.8" r="2" fill={ink} />
          <path d="M15.2 25.5H24.8" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        </>
      );
    case "browLift":
      return (
        <>
          <path d="M10.5 11.5C12.5 9.4 15.8 9.4 17.6 11.5" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <path d="M22.4 11.5C24.2 9.4 27.5 9.4 29.5 11.5" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <circle cx="14" cy="17.5" r="2.2" fill={ink} />
          <circle cx="26" cy="17.5" r="2.2" fill={ink} />
          <path d="M15 25.2C17.5 26.6 22.5 26.6 25 25.2" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "squint":
      return (
        <>
          <path d="M10.5 16.5L17.2 18.2L11 19.6" stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M29.5 16.5L22.8 18.2L29 19.6" stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14.5 26C17.5 24.8 22.5 24.8 25.5 26" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "furrow":
      return (
        <>
          <path d="M10.8 12.2L17.6 14.8" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M29.2 12.2L22.4 14.8" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="14.2" cy="18.5" r="2" fill={ink} />
          <circle cx="25.8" cy="18.5" r="2" fill={ink} />
          <path d="M14.5 26.2C17.5 24.6 22.5 24.6 25.5 26.2" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "eyesUp":
      return (
        <>
          <circle cx="14.5" cy="13.5" r="2.1" fill={ink} />
          <circle cx="26.5" cy="13.5" r="2.1" fill={ink} />
          <path d="M15 25.5H25" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "eyesDown":
      return (
        <>
          <path d="M11 17.5C12.5 19.8 15.5 19.8 17 17.5" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M23 17.5C24.5 19.8 27.5 19.8 29 17.5" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M15.5 25.5H24.5" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "jawDrop":
      return (
        <>
          <circle cx="14" cy="15.5" r="2.2" fill={ink} />
          <circle cx="26" cy="15.5" r="2.2" fill={ink} />
          <ellipse cx="20" cy="25.8" rx="4.2" ry="5.1" fill={ink} />
        </>
      );
    case "pursedLips":
      return (
        <>
          <circle cx="14" cy="16" r="2.1" fill={ink} />
          <circle cx="26" cy="16" r="2.1" fill={ink} />
          <circle cx="20" cy="25.5" r="2.7" fill={ink} />
        </>
      );
    default:
      return (
        <>
          <circle cx="14" cy="16.5" r="2" fill={ink} />
          <circle cx="26" cy="16.5" r="2" fill={ink} />
          <path d="M14.8 25H25.2" stroke={ink} strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
  }
}
