import { useState, useEffect } from "react";
import { emojiNames, standardEmoji } from "@shared/emoji";
import { useConversationServices } from "@view/backend";

export function useTextEmojis(text: string) {
  const { emojiImage } = useConversationServices();
  const [emojis, setEmojis] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    for (const name of emojiNames(text)) {
      if (standardEmoji(name)) continue;
      void emojiImage(name).then(
        (src) => {
          if (active && src) setEmojis((current) => ({ ...current, [name]: src }));
        },
        () => {},
      );
    }
    return () => {
      active = false;
    };
  }, [emojiImage, text]);
  return emojis;
}
