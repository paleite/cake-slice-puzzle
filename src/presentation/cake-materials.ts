import type { CakeTypeId } from "../game/types";

type CakeMaterial = Readonly<{
  light: string;
  frosting: string;
  shade: string;
  seam: string;
  spongeLight: string;
  spongeDark: string;
  cream: string;
}>;

export const CAKE_MATERIALS = {
  strawberry: { light: "#ffc4d0", frosting: "#f09cb3", shade: "#d77e99", seam: "#ad526e", spongeLight: "#edbc8b", spongeDark: "#bc8059", cream: "#fff0d6" },
  lemon: { light: "#fff3aa", frosting: "#f7d96e", shade: "#e0b54c", seam: "#b58b32", spongeLight: "#efd09b", spongeDark: "#c18e58", cream: "#fff7d5" },
  mint: { light: "#c7f0cf", frosting: "#9ed5af", shade: "#71b18d", seam: "#468664", spongeLight: "#e9b889", spongeDark: "#bb8059", cream: "#f0f8dc" },
  blueberry: { light: "#dbd5ff", frosting: "#aaa1e0", shade: "#8578be", seam: "#685a9e", spongeLight: "#e9b889", spongeDark: "#bb8059", cream: "#f5ebff" },
  chocolate: { light: "#d9aa8e", frosting: "#a96d54", shade: "#81503d", seam: "#633d30", spongeLight: "#b37b59", spongeDark: "#80513b", cream: "#f2d6b7" },
  orange: { light: "#ffdab0", frosting: "#f5ac73", shade: "#e48b50", seam: "#b96c38", spongeLight: "#edbb86", spongeDark: "#bc8059", cream: "#fff0d2" },
  vanilla: { light: "#fffdf4", frosting: "#f3eee0", shade: "#c9bdaa", seam: "#918372", spongeLight: "#f0d9b6", spongeDark: "#bd966e", cream: "#fffdf1" },
  "red-velvet": { light: "#c96070", frosting: "#9e304b", shade: "#70243a", seam: "#54182b", spongeLight: "#ac4b56", spongeDark: "#702c3d", cream: "#fff4dc" },
} as const satisfies Record<CakeTypeId, CakeMaterial>;
