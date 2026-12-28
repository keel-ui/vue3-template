import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import type { ThemeConfig } from 'antdv-next';
import { allocateKeelCssVarKey, resolveKeelAntdThemeConfig } from '@keel-ui/components';
import { applyKeelTheme } from '@keel-ui/tokens';
import { runWithElementThemeScope, syncTargetVxeTheme, type MicroAppThemeConfigDto } from '@keel-ui/app-runtime';

type ThemePersist = {
  primaryColor: string;
  isDarkMode: boolean;
  isCompactMode: boolean;
};

const STORAGE_KEY = 'micro_theme_v1';

/**
 * 获取基础 Antdv Next 主题配置
 */
const getBaseThemeConfig = () => {
  return {
    token: {
      // 品牌色
      colorPrimary: '#3371ff',
      colorSuccess: '#52c41a',
      colorWarning: '#faad14',
      colorError: '#ff4d4f',
      colorInfo: '#3371ff',

      // 字体系统
      fontFamily: `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial,
        'Noto Sans', sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol',
        'Noto Color Emoji'`,
      fontSize: 14,
      fontSizeSM: 12,
      fontSizeLG: 16,

      // 尺寸系统
      controlHeight: 32,
      controlHeightSM: 24,
      controlHeightLG: 40,

      // 间距系统
      padding: 16,
      paddingSM: 12,
      paddingXS: 8,
      paddingLG: 24,

      // 圆角系统
      borderRadius: 6,
      borderRadiusSM: 4,
      borderRadiusLG: 8,
    },
    components: {
      Button: {
        borderRadius: 6,
        controlHeight: 32,
      },
      Input: {
        borderRadius: 6,
        controlHeight: 32,
      },
      Select: {
        borderRadius: 6,
        controlHeight: 32,
      },
      Card: {
        borderRadiusLG: 8,
        paddingLG: 24,
      },
      Table: {
        borderRadius: 6,
        padding: 16,
      },
    },
  };
};

const baseAntdThemeConfig = getBaseThemeConfig();

/**
 * 同步 vxe-table / vxe-pc-ui 使用的主题变量。
 *
 * @param root CSS 变量写入目标
 * @param primaryPalette Keel 主色阶
 */
const syncVxeThemeVariables = (
  root: HTMLElement,
  primaryPalette: ReturnType<typeof applyKeelTheme>['primary']
): void => {
  const primary = primaryPalette[6];
  const primaryLighten = primaryPalette[5];
  const primaryDarken = primaryPalette[7];
  /** 调色板输出十六进制色值；在主题层派生 Chrome 90 可用的 RGB 通道。 */
  const hex = primary.replace('#', '');
  const rgb = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16)).join(', ');
  root.style.setProperty('--primary-color-rgb', rgb);
  root.style.setProperty('--primary-1', `rgba(${rgb}, 0.1)`);

  root.style.setProperty('--vxe-ui-font-primary-color', primary);
  root.style.setProperty('--vxe-ui-font-primary-lighten-color', primaryLighten);
  root.style.setProperty('--vxe-ui-font-primary-darken-color', primaryDarken);
  root.style.setProperty('--vxe-ui-font-primary-disabled-color', primaryLighten);
  root.style.setProperty('--vxe-ui-loading-color', primary);
  root.style.setProperty('--vxe-ui-status-info-color', primary);
  root.style.setProperty('--vxe-ui-toolbar-custom-active-background-color', `rgba(${rgb}, 0.12)`);
  root.style.setProperty('--vxe-ui-table-row-hover-background-color', `rgba(${rgb}, 0.08)`);
};

export const useThemeStore = defineStore('theme', () => {
  const primaryColor = ref<string>('#3371ff');
  const isDarkMode = ref<boolean>(false);
  const isCompactMode = ref<boolean>(false);
  const prefixCls = ref<string>('ant');
  const cssVarKey = ref<string>(allocateKeelCssVarKey('app'));

  const themeTokens = computed(() => ({
    ...baseAntdThemeConfig.token,
    colorPrimary: primaryColor.value,
    colorInfo: primaryColor.value,
  }));

  const themeConfig = computed<ThemeConfig>(() =>
    resolveKeelAntdThemeConfig({
      theme: {
        primary: primaryColor.value,
        dark: isDarkMode.value,
        compact: isCompactMode.value,
      },
      dark: isDarkMode.value,
      compact: isCompactMode.value,
      token: themeTokens.value,
      components: baseAntdThemeConfig.components,
      prefixCls: prefixCls.value,
      cssVarKey: cssVarKey.value,
    })
  );

  let root: HTMLElement = document.documentElement;
  const getPopupContainer = () => (root === document.documentElement ? document.body : root);

  /**
   * 绑定当前挂载周期分配的实例前缀与作用域根节点（由 `bootstrapMicroApp.setupApp` 调用）。
   *
   * @param instanceId 本次挂载的全局唯一实例标识
   * @param target 主题变量与作用域属性写入的目标节点
   */
  const bindInstance = (instanceId: string, target: HTMLElement = document.documentElement) => {
    prefixCls.value = instanceId;
    cssVarKey.value = allocateKeelCssVarKey(instanceId);
    root = target;
  };

  const syncCssVariables = () => {
    const applyAll = () => {
      // 统一注入 keel & 兼容变量
      const keelPalette = applyKeelTheme({
        primary: primaryColor.value,
        mirrorToLegacy: true,
        target: root,
        dark: isDarkMode.value,
      });

      // 同步当前实例根节点上的 VXE 明暗属性与主色变量
      syncTargetVxeTheme(root, isDarkMode.value);
      syncVxeThemeVariables(root, keelPalette.primary);

      // 文本和背景色变量（保留暗色/紧凑模式逻辑）
      root.style.setProperty('--text-color-rgb', isDarkMode.value ? '232, 232, 232' : '0, 0, 0');
      root.style.setProperty('--text-color', isDarkMode.value ? '#e8e8e8' : 'rgba(0, 0, 0, 0.88)');
      root.style.setProperty('--text-color-secondary', isDarkMode.value ? '#a6a6a6' : 'rgba(0, 0, 0, 0.65)');
      root.style.setProperty('--bg-color', isDarkMode.value ? '#141414' : '#f0f2f5');
      root.style.setProperty('--bg-color-container', isDarkMode.value ? '#1f1f1f' : '#ffffff');
      root.style.setProperty('--border-color', isDarkMode.value ? '#424242' : '#d9d9d9');
      root.style.setProperty('--border-color-split', isDarkMode.value ? '#303030' : '#f0f0f0');
    };

    if (typeof runWithElementThemeScope === 'function') {
      runWithElementThemeScope(root, applyAll, prefixCls.value);
    } else {
      applyAll();
    }
  };

  const init = (incoming?: MicroAppThemeConfigDto, target = document.documentElement) => {
    root = target;
    // 独立模式与旧版持久化缓存兼容：读取 micro_theme_v1 已存偏好（不覆盖宿主实时下发）
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ThemePersist>;
        if (typeof saved.primaryColor === 'string' && saved.primaryColor) primaryColor.value = saved.primaryColor;
        if (typeof saved.isDarkMode === 'boolean') isDarkMode.value = saved.isDarkMode;
        if (typeof saved.isCompactMode === 'boolean') isCompactMode.value = saved.isCompactMode;
      }
    } catch {
      // ignore
    }

    // 优先使用主应用传递的可序列化主题数据，不依赖跨包算法函数引用比较
    if (typeof incoming?.token?.colorPrimary === 'string') {
      primaryColor.value = incoming.token.colorPrimary;
    }
    if (incoming?.mode) {
      isDarkMode.value = Boolean(incoming.mode.dark);
      isCompactMode.value = Boolean(incoming.mode.compact);
    }

    syncCssVariables();
  };

  const applyFromMain = (incoming?: MicroAppThemeConfigDto) => {
    if (!incoming) return;

    if (typeof incoming.token?.colorPrimary === 'string') {
      primaryColor.value = incoming.token.colorPrimary;
    }

    // 严格消费可序列化的 mode.dark / mode.compact，避免跨包比较算法函数引用
    if (incoming.mode) {
      isDarkMode.value = Boolean(incoming.mode.dark);
      isCompactMode.value = Boolean(incoming.mode.compact);
    }

    syncCssVariables();
  };

  const persist = () => {
    const data: ThemePersist = {
      primaryColor: primaryColor.value,
      isDarkMode: isDarkMode.value,
      isCompactMode: isCompactMode.value,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  };

  const setPrimaryColor = (color: string) => {
    primaryColor.value = color;
  };

  const setDarkMode = (enabled: boolean) => {
    isDarkMode.value = enabled;
  };

  const setCompactMode = (enabled: boolean) => {
    isCompactMode.value = enabled;
  };

  // 监听主题变化，同步 CSS 变量与独立模式持久化
  watch([primaryColor, isDarkMode, isCompactMode], () => {
    // 门户下发的主题只作用于本次挂载，避免覆盖独立应用在同源下的偏好。
    if (root === document.documentElement) persist();
    syncCssVariables();
  });

  return {
    // state
    primaryColor,
    isDarkMode,
    isCompactMode,
    prefixCls,
    cssVarKey,
    // getters
    themeTokens,
    themeConfig,
    // actions
    bindInstance,
    init,
    applyFromMain,
    setPrimaryColor,
    setDarkMode,
    setCompactMode,
    getPopupContainer,
  };
});
