import { Noto_Color_Emoji } from "next/font/google";

// One color emoji font everywhere: Windows' own emoji font has no flags,
// and a ZWJ sequence must look the same on the TV and on phones.
const notoEmoji = Noto_Color_Emoji({
  weight: "400",
  subsets: ["emoji"],
  display: "swap",
});

export function EmojiDisplay({
  emoji,
  className = "",
}: {
  emoji: string;
  className?: string;
}) {
  return (
    <p
      className={`leading-tight break-words ${className}`}
      style={{
        fontFamily: `${notoEmoji.style.fontFamily}, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`,
      }}
    >
      {emoji}
    </p>
  );
}
