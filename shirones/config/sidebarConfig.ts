import type { SidebarConfig } from "@/types/sidebarConfig";

export const sidebarConfig: SidebarConfig = {
  enable: true,
  arrangement: "single",
  side: "left",
  components: [
    { type: "profile", enable: true, slot: "top" },
    { type: "toc", enable: true, slot: "sticky", pages: ["post"] },
    { type: "categories", enable: true, slot: "sticky", collapseAfter: 6 },
    { type: "tags", enable: true, slot: "sticky", collapseAfter: 8 },
  ],
};
