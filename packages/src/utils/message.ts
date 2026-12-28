/**
 * 实例级 Message 与 Confirm 工具（去重版）
 * - 统一收口 Keel UI v4 实例级反馈桥（`createKeelFeedbackBridge`）的 message / modal 调用
 * - 优先消费当前 Vue 实例或已注册激活实例的上下文，杜绝多微应用同屏串色、跨实例误伤与卸载后晚到提示泄漏
 * - 默认同类型消息使用固定 key，避免并发重复叠加；支持字符串与对象两种入参
 */
import type { KeelFeedbackBridge } from '@keel-ui/components';
import { useKeelFeedback } from '@keel-ui/components';
import type { ModalFuncProps } from 'antdv-next';

type MessageLevel = 'success' | 'info' | 'warning' | 'error' | 'loading';

type MessageInput =
  | string
  | {
      /** 消息内容（与旧项目保持兼容，支持 message/content 两种写法） */
      message?: string;
      content?: string;
      /** 自动关闭时间，单位秒 */
      duration?: number;
      /** 指定唯一 key，可覆盖默认去重 key */
      key?: string | number;
      /** 设为 false 关闭去重（默认开启） */
      dedupe?: boolean;
    };

type NormalizedOptions = {
  content: string;
  duration?: number;
  key?: string | number;
  dedupe?: boolean;
};

const DEFAULT_DURATION = 1.5; // 秒

// 为不同类型提供稳定的默认去重 key（各实例独立的 useMessage 上下文互不串扰）
const DEFAULT_KEYS: Record<MessageLevel, string> = {
  success: 'GLOBAL_MSG_SUCCESS',
  info: 'GLOBAL_MSG_INFO',
  warning: 'GLOBAL_MSG_WARNING',
  error: 'GLOBAL_MSG_ERROR',
  loading: 'GLOBAL_MSG_LOADING',
};

/** 同步作用域绑定栈（供 `runWithFeedbackScope` 显式传递当前实例反馈桥或冻结执行作用域）。 */
const scopedExecutionOwners: Array<KeelFeedbackBridge | FeedbackExecutionScope> = [];

const GLOBAL_ACTIVE_FEEDBACK_STACK_KEY = Symbol.for('keel.feedback.activeEventStack');

interface ActiveFeedbackStackEntry {
  readonly bridge: KeelFeedbackBridge;
  readonly event?: Event;
}

/** 挂载周期代数计数与桥归属映射，确保旧实例卸载或同模块重挂后，旧请求绑定的作用域永久失效。 */
let feedbackGenerationSeq = 0;
const bridgeGenerationMap = new WeakMap<KeelFeedbackBridge, number>();

type BridgeWithCycle = KeelFeedbackBridge & {
  readonly isActive?: () => boolean;
  readonly getActiveCycle?: () => number;
};

const isBridgeLiveAndActive = (bridge: KeelFeedbackBridge | null | undefined): bridge is KeelFeedbackBridge => {
  if (!bridge || bridge.isDisposed()) return false;
  const extended = bridge as BridgeWithCycle;
  if (typeof extended.isActive === 'function' && !extended.isActive()) return false;
  return true;
};

const readBridgeActiveCycle = (bridge: KeelFeedbackBridge | null | undefined): number | null => {
  if (!bridge) return null;
  const extended = bridge as BridgeWithCycle;
  return typeof extended.getActiveCycle === 'function' ? extended.getActiveCycle() : null;
};

const resolveCurrentEventFeedbackOwner = (): { matched: boolean; bridge: KeelFeedbackBridge | null } => {
  const holder = globalThis as Record<symbol, unknown>;
  const stack = holder[GLOBAL_ACTIVE_FEEDBACK_STACK_KEY] as ActiveFeedbackStackEntry[] | undefined;
  if (!Array.isArray(stack) || stack.length === 0) return { matched: false, bridge: null };
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const entry = stack[i];
    if (!entry) {
      stack.splice(i, 1);
      continue;
    }
    // 若事件已结束派发（eventPhase === 0），及时剪枝避免过期条目滞留
    if (entry.event && entry.event.eventPhase === 0) {
      stack.splice(i, 1);
      continue;
    }
    // 命中事件所属实例后即锁定归属：即使该实例当前已失活，也必须返回 null 静默丢弃，绝不回落至其他存活实例
    return {
      matched: true,
      bridge: isBridgeLiveAndActive(entry.bridge) ? entry.bridge : null,
    };
  }
  return { matched: false, bridge: null };
};

/** 请求或异步任务发起时捕获的实例反馈作用域。 */
export interface FeedbackExecutionScope {
  readonly __keelFeedbackScope: true;
  readonly bridge: KeelFeedbackBridge | null;
  readonly generation: number;
  readonly activeCycle: number | null;
  readonly isAlive: () => boolean;
}

const isFeedbackExecutionScope = (value: unknown): value is FeedbackExecutionScope =>
  Boolean(value && typeof value === 'object' && '__keelFeedbackScope' in value);

/**
 * 在指定实例反馈桥或冻结执行作用域内同步执行回调，使回调内发起的请求自动绑定该实例与激活周期。
 *
 * @param owner 目标实例反馈桥或前置捕获的 `FeedbackExecutionScope`
 * @param fn 待执行回调
 */
export const runWithFeedbackScope = <T>(
  owner: KeelFeedbackBridge | FeedbackExecutionScope | null | undefined,
  fn: () => T
): T => {
  if (!owner) return fn();
  scopedExecutionOwners.push(owner);
  try {
    return fn();
  } finally {
    const idx = scopedExecutionOwners.lastIndexOf(owner);
    if (idx !== -1) scopedExecutionOwners.splice(idx, 1);
  }
};

/**
 * 读取当前 Vue `<script setup>` 注入的实例反馈桥（非 setup 上下文安全返回 null）。
 */
export const getInjectedFeedbackBridge = (): KeelFeedbackBridge | null => {
  try {
    return useKeelFeedback();
  } catch {
    return null;
  }
};

/** 只有首次挂载的初始激活周期能安全接收缺少来源的调用。 */
let initialScope: FeedbackExecutionScope | undefined;

/** 同一任务的请求共享取消信号。弱引用使任务结束后作用域可一同释放。 */
type RequestSignal = Pick<AbortSignal, 'aborted'>;
const taskScopes = new WeakMap<RequestSignal, FeedbackExecutionScope>();

/** Axios 合并配置会深拷贝普通对象。用实例保留原桥身份，确保同一激活周期的 401 可以去重。 */
class FeedbackScopeSnapshot implements FeedbackExecutionScope {
  readonly __keelFeedbackScope = true;
  readonly bridge: KeelFeedbackBridge | null;
  readonly generation: number;
  readonly activeCycle: number | null;

  constructor(bridge: KeelFeedbackBridge | null) {
    this.bridge = isBridgeLiveAndActive(bridge) ? bridge : null;
    this.generation = this.bridge ? (bridgeGenerationMap.get(this.bridge) ?? -1) : -1;
    this.activeCycle = readBridgeActiveCycle(this.bridge);
  }

  readonly isAlive = (): boolean =>
    isBridgeLiveAndActive(this.bridge) &&
    (this.generation === -1 || bridgeGenerationMap.get(this.bridge) === this.generation) &&
    this.activeCycle === readBridgeActiveCycle(this.bridge);
}

/** 登记本次挂载，并返回仅注销当前代的幂等清理函数。 */
export const registerFeedbackBridge = (bridge: KeelFeedbackBridge): (() => void) => {
  const generation = ++feedbackGenerationSeq;
  bridgeGenerationMap.set(bridge, generation);
  initialScope = generation === 1 ? new FeedbackScopeSnapshot(bridge) : undefined;
  return () => {
    if (bridgeGenerationMap.get(bridge) !== generation) return;
    bridgeGenerationMap.delete(bridge);
    if (initialScope?.bridge === bridge) initialScope = undefined;
  };
};

/** undefined 表示没有同步上下文，null 表示已命中失活事件，后者禁止回退。 */
const currentOwner = () => {
  const explicit = scopedExecutionOwners[scopedExecutionOwners.length - 1];
  if (explicit) return explicit;
  const injected = getInjectedFeedbackBridge();
  if (injected) return injected;
  const event = resolveCurrentEventFeedbackOwner();
  return event.matched ? event.bridge : undefined;
};

/**
 * 请求发起时先取显式或同步归属。跨 await 后可用同一任务的 signal 找回原作用域。
 * 即便原作用域已失效也不重新选取实例，以免旧请求进入新周期。
 */
export const captureFeedbackScope = (
  preferred?: KeelFeedbackBridge | FeedbackExecutionScope | null,
  signal?: RequestSignal
): FeedbackExecutionScope => {
  const owner = preferred ?? currentOwner();
  const previous = signal && taskScopes.get(signal);
  if (owner === undefined && previous) return previous;

  const origin = owner === undefined && initialScope?.isAlive() ? initialScope : owner;
  const scope = isFeedbackExecutionScope(origin) ? origin : new FeedbackScopeSnapshot(origin ?? null);
  if (!signal) return scope;
  if (!previous) {
    taskScopes.set(signal, scope);
    return scope;
  }
  if (
    previous.bridge === scope.bridge &&
    previous.generation === scope.generation &&
    previous.activeCycle === scope.activeCycle
  ) {
    return previous;
  }

  // 同一信号不能换实例或激活周期。即使调用方持有的是最新的桥，也不能复活旧任务。
  const invalid = new FeedbackScopeSnapshot(null);
  taskScopes.set(signal, invalid);
  return invalid;
};

/** 显式绑定失效时直接丢弃，禁止向后来挂载或激活的实例投递。 */
export const resolveActiveFeedbackBridge = (
  preferred?: KeelFeedbackBridge | FeedbackExecutionScope | null
): KeelFeedbackBridge | null => {
  const scope = captureFeedbackScope(preferred);
  return scope.isAlive() ? scope.bridge : null;
};

const normalize = (input: MessageInput): NormalizedOptions => {
  if (typeof input === 'string') {
    return { content: input };
  }
  return {
    content: input.content ?? input.message ?? '',
    duration: input.duration,
    key: input.key,
    dedupe: input.dedupe,
  };
};

const openByType = (
  type: MessageLevel,
  input: MessageInput,
  preferred?: KeelFeedbackBridge | FeedbackExecutionScope | null
) => {
  const bridge = resolveActiveFeedbackBridge(preferred);
  if (!bridge) return undefined;
  const { content, duration, key, dedupe } = normalize(input);
  const finalKey = dedupe === false ? key : (key ?? DEFAULT_KEYS[type]);
  // 使用实例级 open + 固定 key，将并发的同类消息合并为一条且不跨实例污染
  return bridge.message.open({ type, content, duration: duration ?? DEFAULT_DURATION, key: finalKey });
};

/**
 * 在当前存活实例的上下文中弹出确认对话框（继承实例主题、语言与挂载容器）。
 *
 * @param config 确认框配置
 * @returns 用户确认返回 `true`，取消、失活或实例已销毁返回 `false`
 */
export const confirmInCurrentInstance = (
  config: Omit<ModalFuncProps, 'onOk' | 'onCancel'>,
  preferred?: KeelFeedbackBridge | FeedbackExecutionScope | null
): Promise<boolean> => {
  const bridge = resolveActiveFeedbackBridge(preferred);
  if (!bridge) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    const finish = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      resolve(confirmed);
    };
    const userAfterClose = config.afterClose;
    const handle = bridge.modal.confirm({
      ...config,
      onOk: () => finish(true),
      onCancel: () => finish(false),
      afterClose: () => {
        finish(false);
        userAfterClose?.();
      },
    });
    // 若实例在确认框打开期间失活或卸载，bridge.setActive(false) / dispose() 会销毁弹窗并立即结束挂起 Promise
    void handle.then(
      confirmed => finish(Boolean(confirmed)),
      () => finish(false)
    );
  });
};

/**
 * 在 Vue `<script setup>` 内创建绑定当前微应用实例的消息工具，避免多实例并存时受其他挂载实例干扰。
 */
export const useScopedMessage = () => {
  const bridge = useKeelFeedback();
  return {
    open: (input: MessageInput & { type: MessageLevel }) => openByType(input.type, input, bridge),
    success: (input: MessageInput) => openByType('success', input, bridge),
    info: (input: MessageInput) => openByType('info', input, bridge),
    warning: (input: MessageInput) => openByType('warning', input, bridge),
    error: (input: MessageInput) => openByType('error', input, bridge),
    loading: (input: MessageInput) => openByType('loading', input, bridge),
  };
};

export const customMessage = {
  open: (input: MessageInput & { type: MessageLevel }, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType(input.type, input, scope),
  success: (input: MessageInput, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType('success', input, scope),
  info: (input: MessageInput, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType('info', input, scope),
  warning: (input: MessageInput, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType('warning', input, scope),
  error: (input: MessageInput, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType('error', input, scope),
  loading: (input: MessageInput, scope?: KeelFeedbackBridge | FeedbackExecutionScope | null) =>
    openByType('loading', input, scope),
};
