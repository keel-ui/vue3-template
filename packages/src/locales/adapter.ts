import { createHostLocaleBridge } from '@keel-ui/app-runtime/locale';
import { cancelLocaleChange, i18n, installLocale, setAppLocale, t } from './index';

const hostLocaleBridge = createHostLocaleBridge({
  setLocale: setAppLocale,
  cancelPending: cancelLocaleChange,
  getDocumentTitle: () => t('app.name'),
  requestReload: target => import('./reload').then(({ requestLocaleReload }) => requestLocaleReload(target)),
});

/** 独立启动语言加载失败标志（供语言选择器展示提示与允许重试）。 */
export const { initialLocaleFailed } = hostLocaleBridge;

/** 供 @keel-ui/app-runtime 使用的微应用语言适配器。 */
export const localeAdapter = hostLocaleBridge.createLocaleAdapter(app => {
  app.use(i18n);
  installLocale(app);
});
