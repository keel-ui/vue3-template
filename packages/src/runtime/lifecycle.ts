import { createApp } from 'vue';
import { createPinia, disposePinia } from 'pinia';
import { resolveAuthMode } from '@/utils/auth';
import { setupMicroAppRouterBridge } from '@/utils/microAppRouterBridge';
import { manageApplicationStyles } from '@/utils/styleManager';
import { useThemeStore } from '@/store/theme';
import { cancelLocaleChange, i18n, installLocale } from '@/locales';
import { applyHostLocale, initializeLocale, startLocaleSync } from '@/locales/bridge';
import type { MicroAppLifecycleProps } from '@/types/microAppBridge';
import { createApplicationRouter } from './router';

const appName = import.meta.env.VITE_SUB_APP_NAME;

/** 每个挂载周期独立持有路由、状态和事件资源。卸载后不再接纳旧的异步初始化结果。 */
export function createApplicationLifecycle(embedded: boolean) {
  let current: AbortController | undefined;
  let theme: ReturnType<typeof useThemeStore> | undefined;

  function unmount() {
    current?.abort();
    current = undefined;
    theme = undefined;
  }

  async function mount(props: MicroAppLifecycleProps) {
    if (embedded && !props.container) throw new Error('微应用挂载需要宿主提供 container 容器');
    unmount();
    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    const onDispose = (cleanup: () => void) => signal.addEventListener('abort', cleanup, { once: true });
    const activeRule = props.routerBase || import.meta.env.VITE_ACTIVE_RULE || `/${appName}`;
    try {
      const parent = props.container ?? document;
      const root =
        parent.querySelector<HTMLElement>('#app') ?? parent.querySelector<HTMLElement>(`#${CSS.escape(appName)}`);
      if (!root) throw new Error(`未找到 ${appName} 挂载节点`);
      resolveAuthMode(props);
      onDispose(cancelLocaleChange);
      await initializeLocale(props, !embedded);
      if (signal.aborted) return;
      // 先确定语言，再求值路由、静态 Schema 与列定义。
      const [{ default: App }, { routes }] = await Promise.all([import('../App.vue'), import('../router')]);
      if (signal.aborted) return;
      const router = createApplicationRouter(
        routes,
        activeRule,
        !embedded && import.meta.env.VITE_STANDALONE_DEPLOY === 'true'
      );
      const pinia = createPinia();
      const app = createApp(App);
      let mounted = false;
      onDispose(() => {
        if (mounted) app.unmount();
        router.options.history.destroy();
        disposePinia(pinia);
      });
      if (embedded && props.container) onDispose(manageApplicationStyles(appName, props.container));
      app.use(pinia).use(router).use(i18n);
      installLocale(app);
      theme = useThemeStore(pinia);
      const target = embedded ? root : document.documentElement;
      const marker = embedded ? 'data-keel-scope' : 'data-keel-standalone';
      if (!target.hasAttribute(marker)) {
        target.setAttribute(marker, '');
        onDispose(() => target.removeAttribute(marker));
      }
      theme.init(props.themeConfig, target);
      app.mount(root);
      mounted = true;
      onDispose(startLocaleSync(!embedded));
      await router.isReady();
      if (signal.aborted) return;
      if (embedded) {
        onDispose(setupMicroAppRouterBridge({ router, appName, activeRule }));
      } else {
        const frame = requestAnimationFrame(() => window.__KEEL_LOCALE_RELOAD__?.finish());
        onDispose(() => cancelAnimationFrame(frame));
        const { initialRoute } = window as Window & { initialRoute?: string };
        if (initialRoute) await router.push(initialRoute);
      }
    } catch (error) {
      if (signal.aborted) return;
      unmount();
      throw error;
    }
  }

  async function update(props: MicroAppLifecycleProps) {
    if (!theme) return;
    theme.applyFromMain(props.themeConfig);
    await applyHostLocale(props);
  }

  return { bootstrap: () => Promise.resolve(), mount, update, unmount };
}
