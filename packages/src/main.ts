import '@keel-ui/app-runtime/polyfills/chrome90';
import { bootstrapMicroApp } from '@keel-ui/app-runtime';
import { resolveAuthMode } from '@/utils/auth';
import { useThemeStore } from '@/store/theme';
import { localeAdapter } from '@/locales/adapter';

bootstrapMicroApp({
  appName: import.meta.env.VITE_SUB_APP_NAME,
  activeRule: import.meta.env.VITE_ACTIVE_RULE,
  standaloneDeploy: import.meta.env.VITE_STANDALONE_DEPLOY === 'true',
  loadApp: () => import('./App.vue'),
  loadRoutes: () => import('./router').then(module => module.routes),
  onBeforeMount: ({ props }) => {
    resolveAuthMode(props);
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
