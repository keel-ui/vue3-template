import '@/polyfills/chrome90';
import { qiankunWindow, renderWithQiankun } from 'vite-plugin-qiankun/dist/helper';
import { createApplicationLifecycle } from './runtime/lifecycle';

const embedded = Boolean(qiankunWindow.__POWERED_BY_QIANKUN__);
const lifecycle = createApplicationLifecycle(embedded);

renderWithQiankun(lifecycle);
if (!embedded) {
  void lifecycle.mount({}).catch(error => {
    window.__KEEL_LOCALE_RELOAD__?.fail();
    console.error('[bootstrap] 应用初始化失败', error);
  });
}

if (import.meta.hot) import.meta.hot.dispose(lifecycle.unmount);
