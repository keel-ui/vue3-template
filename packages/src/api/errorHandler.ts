import { captureFeedbackScope, customMessage, type FeedbackExecutionScope } from '@/utils/message';

/**
 * 处理业务逻辑错误（经由实例级去重反馈桥展示，避免并发重复弹窗或跨微应用串扰）
 * @param errorMessage 错误消息
 * @param scope 可选的请求创建期捕获的实例反馈作用域（实例卸载重挂后将静默忽略）
 */
export const handleBusinessError = (errorMessage: string, scope?: FeedbackExecutionScope) => {
  customMessage.error(errorMessage, scope);
};

/**
 * 绑定当前挂载周期与实例反馈对象，供异步任务或网络请求在完成时按发起实例归属投递错误提示。
 */
export const createScopedBusinessErrorHandler = (scope: FeedbackExecutionScope = captureFeedbackScope()) => {
  return (errorMessage: string) => handleBusinessError(errorMessage, scope);
};
