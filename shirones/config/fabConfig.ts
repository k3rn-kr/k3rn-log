import type { FabConfig } from "@/types/fabConfig";

// 작은 화면에서는 고정 버튼이 본문을 덮지 않도록 상단 메뉴만 사용합니다.
export const fabConfig: FabConfig = {
  enable: true,
  size: "small",
  items: [{ type: "top", enable: true, devices: ["desktop"] }],
};
