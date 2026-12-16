import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { resolveMicroAppFullPath } from '@/utils/microAppRouterBridge';

/** 独立部署使用根路径，门户及本地开发使用激活路径，首次导航保留查询参数与锚点。 */
export function createApplicationRouter(routes: RouteRecordRaw[], activeRule: string, standalone: boolean) {
  const base = standalone ? '/' : activeRule.replace(/\/?$/, '/');
  const router = createRouter({ history: createWebHistory(base), routes });
  if (!standalone) {
    const unsubscribe = router.beforeEach(to => {
      unsubscribe();
      const expected = resolveMicroAppFullPath(activeRule, window.location);
      return expected && expected !== to.fullPath ? expected : true;
    });
  }
  return router;
}
