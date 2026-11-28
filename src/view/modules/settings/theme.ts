import { useEffect } from "react";

import type { Theme } from "@domain/settings";

/** Applies the theme to the page, following the OS while it is "system". */
export function useTheme(theme: Theme) {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && media.matches),
      );
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}
