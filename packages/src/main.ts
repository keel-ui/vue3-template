import '@keel-ui/app-runtime/polyfills/chrome90';
import { bootstrapMicroApp } from '@keel-ui/app-runtime';
import {
  createKeelFeedbackBridge,
  createKeelStyleScope,
  KEEL_FEEDBACK_INJECTION_KEY,
  KEEL_STYLE_SCOPE_KEY,
} from '@keel-ui/components';
import { resolveAuthMode } from '@/utils/auth';
import { registerFeedbackBridge } from '@/utils/message';
import { useThemeStore } from '@/store/theme';
import { localeAdapter } from '@/locales/adapter';

const appName = import.meta.env.VITE_SUB_APP_NAME;

bootstrapMicroApp({
  appName,
  activeRule: import.meta.env.VITE_ACTIVE_RULE,
  standaloneDeploy: import.meta.env.VITE_STANDALONE_DEPLOY === 'true',
  loadApp: () => import('./App.vue'),
  loadRoutes: () => import('./router').then(module => module.routes),
  onBeforeMount: ({ props }) => {
    resolveAuthMode(props);
  },
  setupApp: ({ app, pinia, embedded, instanceId, target, props, onDispose }) => {
    const themeStore = useThemeStore(pinia);
    themeStore.bindInstance(instanceId, target);

    const styleScope = createKeelStyleScope({
      instanceId,
      root: target,
      container: props.container,
    });
    app.provide(KEEL_STYLE_SCOPE_KEY, styleScope);
    onDispose(styleScope.dispose);

    const feedbackBridge = createKeelFeedbackBridge({
      instanceId,
      getPopupContainer: () => (target === document.documentElement ? document.body : target),
    });
    app.provide(KEEL_FEEDBACK_INJECTION_KEY, feedbackBridge);
    onDispose(registerFeedbackBridge(feedbackBridge));
    onDispose(feedbackBridge.dispose);

    if (embedded) {
      const normalizeEventInstanceId = (raw: string): string => {
        const cleaned = raw
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/-{2,}/g, '-')
          .replace(/^-+|-+$/g, '');
        if (!cleaned) return '';
        return /^[a-z]/.test(cleaned) ? cleaned : `k-${cleaned}`;
      };
      const matchesCurrentInstance = (event: Event): boolean => {
        const detail = (event as CustomEvent<{ appName?: string; instanceId?: string }>).detail;
        if (!detail || typeof detail !== 'object') return true;
        if (detail.appName !== undefined && detail.appName !== null && String(detail.appName).trim() !== '') {
          if (String(detail.appName) !== appName) return false;
        }
        if ('instanceId' in detail && detail.instanceId !== undefined && detail.instanceId !== null) {
          const rawEventId = String(detail.instanceId).trim();
          if (!rawEventId) return false;
          const rawHostId = typeof props.instanceId === 'string' ? props.instanceId.trim() : '';
          return (
            rawEventId === instanceId ||
            (Boolean(rawHostId) && rawEventId === rawHostId) ||
            normalizeEventInstanceId(rawEventId) === instanceId
          );
        }
        return true;
      };
      const handleDeactivate = (event: Event) => {
        if (matchesCurrentInstance(event)) {
          feedbackBridge.setActive(false, true);
        }
      };
      const handleActivate = (event: Event) => {
        if (matchesCurrentInstance(event)) {
          feedbackBridge.setActive(true, false);
        }
      };
      window.addEventListener('qiankun-app-deactivate', handleDeactivate);
      window.addEventListener('qiankun-app-activate', handleActivate);
      onDispose(() => {
        window.removeEventListener('qiankun-app-deactivate', handleDeactivate);
        window.removeEventListener('qiankun-app-activate', handleActivate);
      });
    }
  },
  locale: localeAdapter,
  createTheme: pinia => {
    const theme = useThemeStore(pinia);
    return {
      init: (themeConfig, target) => theme.init(themeConfig, target),
      update: themeConfig => theme.applyFromMain(themeConfig),
    };
  },
  hot: import.meta.hot,
});
