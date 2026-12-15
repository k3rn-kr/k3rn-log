import type { FontConfig, ResolvedFontOptions } from "@/types/fontConfig.ts";
import { withUserConfig } from "@/utils/config-overlay.ts";
import { resolveFontOptions as resolve } from "@/utils/font-options.ts";

export const fontConfig: FontConfig = withUserConfig("font", {
	mode: "system",
	fontFamilies: [],
	subsetting: {
		enable: false, // 启用自动化子集裁剪
		includeContent: true, // 扫描 src/content/ 下所有文章
		includeI18n: true, // 扫描全部 10 种语言词典
		includeConfig: true, // 扫描站点配置与导航
		includeCommon: true, // 包含常用标点与基础字符
		allowRemoteText: false, // 允许抓取 Meting 云端歌单曲目文本参与字形提取
	},

	/**
	 * 字体打包体积预算限制（子集化后通常仅 300KB ~ 1MB）
	 */
	budget: {
		maxTotalBytes: 6 * 1024 * 1024, // 全站引用自定义字体总大小上限：6MB
		maxFamilyBytes: 4 * 1024 * 1024, // 单个字体族文件大小上限：4MB
	},
});

/** 经过校验与标准化处理后的字体配置对象，由 Astro 模板与 CSS 消费 */
export const resolvedFontOptions: ResolvedFontOptions = resolve(fontConfig);

/** 字体配置解析与校验函数 */
export const resolveFontOptions: (config: FontConfig) => ResolvedFontOptions =
	resolve;

