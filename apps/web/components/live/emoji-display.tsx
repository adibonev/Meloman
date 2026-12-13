import { Noto_Color_Emoji } from "next/font/google";
import { emojiFontStack } from "./emoji-font-stack";

// One color emoji font for the TV and Android: Windows' own emoji font has
// no flags. Apple devices use their own (see emojiFontStack).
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
      style={{ fontFamily: emojiFontStack(notoEmoji.style.fontFamily) }}
    >
      {emoji}
    </p>
  );
}
