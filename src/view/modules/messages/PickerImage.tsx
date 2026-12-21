import type { CustomEmojiPreview } from "@domain/thread";
import { useConversationServices } from "@view/backend";
import { useEffect, useRef, useState } from "react";

export function PickerImage({ name, src }: CustomEmojiPreview) {
  const { emojiImage } = useConversationServices();
  const placeholder = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<string>();
  useEffect(() => {
    if (src || image || !placeholder.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void emojiImage(name).then(setImage, () => {});
    });
    observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [name, src, image, emojiImage]);
  return src || image ? (
    <img src={src ?? image} alt="" className="size-6 object-contain" />
  ) : (
    <span ref={placeholder} className="truncate px-0.5 text-xs">
      {name}
    </span>
  );
}
