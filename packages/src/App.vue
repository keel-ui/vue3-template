<script setup lang="ts">
import { currentAppLocale } from '@/locales/protocol';
import { routes } from './router';
import { useMicroAppContext, useMicroAppEmbedded } from '@keel-ui/app-runtime';
import {
  KEEL_DEFAULT_ICON_PREFIX_CLS,
  KEEL_FOCUS_COMPONENT_CONFIG,
  useKeelFeedback,
  useKeelStyleScope,
} from '@keel-ui/components';
import { useRouteMenu } from './hooks/useRouteMenu';
import { usePageKeepAliveMax } from './hooks/usePageKeepAliveMax';
import { useThemeStore } from './store/theme';
import { computed, defineAsyncComponent, type FunctionalComponent } from 'vue';
import { ConfigProvider } from 'antdv-next';
import { antdAppLocale } from '@/locales/antd';
/** 仅独立运行需要导航布局，宿主挂载不下载其实现。 */
const MainLayout = defineAsyncComponent(() => import('@/layout/MainLayout.vue'));

const runtimeContext = useMicroAppContext();
const embedded = useMicroAppEmbedded();
const styleScope = useKeelStyleScope();
const feedbackBridge = useKeelFeedback();
const PassthroughProvider: FunctionalComponent = (_, { slots }) => slots.default?.();
const StyleScopeProvider = computed(() => styleScope?.Provider ?? PassthroughProvider);

const pageKeepAliveMax = usePageKeepAliveMax();
const isDev = import.meta.env.MODE.includes('development');
// 是否在独立部署时强制显示导航布局
// 独立部署读取 packages/.env.production.standalone。把其中的 VITE_STANDALONE_LAYOUT 改为 false 后，单独部署就不显示导航。
const showStandaloneLayout = import.meta.env.VITE_STANDALONE_LAYOUT === 'true';

// 挂载期由实例上下文固化 embedded 标志，避免多应用失活/重挂或宿主标志抖动误显独立布局
const showLayout = computed(() => !embedded && (isDev || showStandaloneLayout));

// 本地服务 路由菜单
const { selectedKeys } = useRouteMenu(routes);

// 主题配置（每个挂载实例拥有独立 prefixCls、cssVar.key 与样式桶）
const themeStore = useThemeStore();
const themeConfig = computed(() => themeStore.themeConfig);
const instancePrefixCls = computed(() => runtimeContext?.instanceId || themeStore.prefixCls);
</script>

<template>
  <component :is="StyleScopeProvider">
    <ConfigProvider
      :prefix-cls="instancePrefixCls"
      :icon-prefix-cls="KEEL_DEFAULT_ICON_PREFIX_CLS"
      :get-popup-container="themeStore.getPopupContainer"
      :theme="themeConfig"
      :locale="antdAppLocale"
      :radio="KEEL_FOCUS_COMPONENT_CONFIG.radio"
      :checkbox="KEEL_FOCUS_COMPONENT_CONFIG.checkbox"
      :select="KEEL_FOCUS_COMPONENT_CONFIG.select"
      :tree-select="KEEL_FOCUS_COMPONENT_CONFIG.treeSelect"
    >
      <component :is="feedbackBridge.Holder" v-if="feedbackBridge" />
      <div class="micro-app" :lang="currentAppLocale">
        <!-- 独立运行或本地开发模式 -->
        <MainLayout v-if="showLayout" :routes="routes" :selected-keys="selectedKeys" />

        <!-- qiankun 环境中运行 -->
        <!-- keep-alive 必须设置 max：缓存页的响应式副作用在失活后仍常驻，无上限缓存会随访问页数线性拖慢整个应用 -->
        <!-- 不使用 out-in 过渡：退场动画会把新页面挂载推迟 200ms，与门户切换动画叠加造成右侧空白闪烁 -->
        <div v-else class="micro-content">
          <router-view v-slot="{ Component, route }">
            <keep-alive :max="pageKeepAliveMax">
              <component :is="Component" v-if="route.meta.keepAlive === true" :key="route.name || route.fullPath" />
            </keep-alive>
            <component :is="Component" v-if="route.meta.keepAlive !== true" :key="route.fullPath" />
          </router-view>
        </div>
      </div>
    </ConfigProvider>
  </component>
</template>

<style scoped lang="less">
@import './app.less';
</style>
