import { t } from '@/locales';
/**
 * 错误处理工具
 */
import { customMessage, type FeedbackExecutionScope } from './message';
import { clearAuthInfo } from '@keel-ui/utils';

// 错误消息映射
const ERROR_MESSAGES: Record<number, string> = {
  401: 'http.unauthorized',
  403: 'http.forbidden',
  404: 'http.notFound',
  500: 'http.serverError',
};

// 避免重复跳转登录页（按本轮延迟窗口追踪全部仍存活实例的 401 意图，防止过期实例锁死后续存活实例跳转）
let hasNavigatedFor401 = false;
let pending401TimerActive = false;
const pending401Scopes: Array<FeedbackExecutionScope | null> = [];
let last401ToastTime = 0;
const last401ToastByBridge = new WeakMap<object, { time: number; activeCycle: number | null }>();

const shouldShow401Toast = (now: number, scope?: FeedbackExecutionScope): boolean => {
  const bridge = scope?.bridge;
  if (bridge && typeof bridge === 'object') {
    const prev = last401ToastByBridge.get(bridge);
    const activeCycle = scope?.activeCycle ?? null;
    if (!prev || prev.activeCycle !== activeCycle || now - prev.time > 3000) {
      last401ToastByBridge.set(bridge, { time: now, activeCycle });
      return true;
    }
    return false;
  }
  if (now - last401ToastTime > 3000) {
    last401ToastTime = now;
    return true;
  }
  return false;
};

/**
 * 判断当前是否已经在登录页面
 */
const isAlreadyOnLoginPage = () => {
  const currentPath = window.location.pathname;
  const currentHash = window.location.hash;
  return currentPath.includes('/login') || currentHash.includes('/login');
};

const redirectToLogin = (scope?: FeedbackExecutionScope) => {
  // 如果已经在登录页或已完成跳转，绝不重复重定向/刷页
  if (isAlreadyOnLoginPage() || hasNavigatedFor401) return;
  if (scope && !scope.isAlive()) return;

  pending401Scopes.push(scope ?? null);
  if (pending401TimerActive) return;
  pending401TimerActive = true;

  // 稍作延迟，确保提示能被用户看到
  const go = () => {
    pending401TimerActive = false;
    const claimedScopes = pending401Scopes.splice(0);
    // 仅当本轮窗口内仍存在至少一个存活实例（或无作用域显式调用）时才执行跳转；
    // 若发起 401 请求的旧实例均已失活或卸载重挂，则取消过期导航，不阻断后续存活实例。
    const hasAliveClaim = claimedScopes.some(item => item === null || item.isAlive());
    if (!hasAliveClaim) {
      return;
    }
    if (isAlreadyOnLoginPage() || hasNavigatedFor401) {
      return;
    }
    hasNavigatedFor401 = true;

    // 判断是否在 qiankun 微前端主应用下
    const isInQiankun = typeof window !== 'undefined' && Boolean((window as any).__POWERED_BY_QIANKUN__);
    const activeRule = import.meta.env.VITE_ACTIVE_RULE || `/${import.meta.env.VITE_SUB_APP_NAME || ''}`;
    const cleanActiveRule = activeRule.endsWith('/') ? activeRule.slice(0, -1) : activeRule;
    // 宿主门户和根路径独立部署均使用 /login，本地微应用保留激活前缀。
    const standalone = import.meta.env.VITE_STANDALONE_DEPLOY === 'true';
    const loginPath = isInQiankun || standalone ? '/login' : `${cleanActiveRule}/login`;

    try {
      // 在微前端和独立运行场景，统一跳主窗口的登录页
      const topWindow: Window = window.top || window;
      if (topWindow.location.pathname.includes('/login')) return;
      topWindow.location.assign(loginPath);
    } catch {
      if (window.location.pathname.includes('/login')) return;
      window.location.assign(loginPath);
    }
  };

  // 使用较短延时，避免影响交互
  setTimeout(go, 500);
};

/**
 * 处理HTTP错误响应
 * @param status HTTP状态码
 * @param errorMessage 自定义错误消息
 * @param scope 可选的请求创建期绑定的实例反馈作用域
 */
export function handleHttpError(status: number, errorMessage?: string, scope?: FeedbackExecutionScope) {
  if (scope && !scope.isAlive()) return;
  const defaultMessage = t(ERROR_MESSAGES[status] || 'http.unknown');
  const finalMessage = errorMessage || defaultMessage;

  if (status === 401) {
    // 401 提示按实例与激活周期进行 3 秒防抖，避免并发轰炸，同时不因过期实例静默其他存活实例提示
    const now = Date.now();
    if (shouldShow401Toast(now, scope)) {
      customMessage.error(finalMessage, scope);
    }

    if (!isAlreadyOnLoginPage() && !hasNavigatedFor401) {
      if (!pending401TimerActive) {
        clearAuthInfo();
      }
      redirectToLogin(scope);
    }
    return;
  }

  // 显示错误消息
  customMessage.error(finalMessage, scope);
}

/**
 * 检查响应状态并处理错误
 * @param response 响应对象
 * @param autoHandle 是否自动处理错误
 */
export function checkResponseStatus(response: any, autoHandle = true) {
  if (response?.status && response.status !== 200) {
    if (autoHandle) {
      handleHttpError(response.status, response.message);
    }
    return false;
  }
  return true;
}
/**
 * 从 HTTP 错误响应中提取错误消息
 * @param error 错误对象
 */
async function extractErrorMessage(error: any): Promise<string | undefined> {
  const responseData = error.response?.data;
  if (!responseData) return undefined;

  // 1. 如果是 Blob 对象（常见于 responseType: 'blob' 的导出/调试/上传接口报错）
  if (responseData instanceof Blob) {
    try {
      if (typeof responseData.text === 'function') {
        const text = await responseData.text();
        const parsed = JSON.parse(text);
        return parsed.message || parsed.msg || parsed.tips;
      }
    } catch (e) {
      console.warn('Failed to parse error Blob response as JSON:', e);
      return undefined;
    }
  }

  // 2. 如果已经是对象
  if (typeof responseData === 'object') {
    return responseData.message || responseData.msg || responseData.tips;
  }

  // 3. 如果是 JSON 字符串
  if (typeof responseData === 'string') {
    try {
      const parsed = JSON.parse(responseData);
      return parsed.message || parsed.msg || parsed.tips;
    } catch {
      return responseData;
    }
  }

  return undefined;
}

/**
 * 全局错误处理器
 * @param error 错误对象
 */
export async function globalErrorHandler(error: any) {
  // 主动取消仍向调用方拒绝，不能显示断网提示或触发认证处理。
  if (error?.code === 'ERR_CANCELED') return;
  const scope = error?.config?.__feedbackScope as FeedbackExecutionScope | undefined;
  if (scope && !scope.isAlive()) return;

  // 网络错误
  if (!navigator.onLine) {
    customMessage.error(t('http.offline'), scope);
    return;
  }

  // HTTP错误
  if (error.response?.status) {
    const errorMessage = await extractErrorMessage(error);
    handleHttpError(error.response.status, errorMessage, scope);
    return;
  }

  // 其他错误
  const errorMessage = error.message || t('http.unknown');
  customMessage.error(errorMessage, scope);
}

/**
 * 统一处理响应错误，保持与老项目一致的拦截行为
 */
export async function handleErrorResponse(error: any) {
  await globalErrorHandler(error);
  return Promise.reject(error);
}
