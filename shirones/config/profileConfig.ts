import type { ProfileConfig } from "@/types/config";
import profile from "../profile.json";

export const profileConfig: ProfileConfig = {
  ...profile,
  links: [
    { name: "RSS", icon: "material-symbols:rss-feed-rounded", url: "/rss.xml" },
  ],
};
