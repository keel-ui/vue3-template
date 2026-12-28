<script setup lang="ts">
import { ref, computed, h, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { Dropdown, type DropdownProps } from 'antdv-next';
import { GlobalOutlined, DownOutlined, CheckOutlined, LoadingOutlined } from '@antdv-next/icons';
import { requestLocaleReload } from '@/locales/reload';
import { initialLocaleFailed } from '@/locales/adapter';
import { currentAppLocale, setAppLocale, t, type AppLocale } from '@/locales';
import { getInjectedFeedbackBridge, useScopedMessage } from '@/utils/message';

/** 独立运行模式的语言选择器，采用现代互联网后台通用的 Dropdown 下拉菜单设计 */
defineOptions({ name: 'LocaleSelect' });

const route = useRoute();
const feedbackBridge = getInjectedFeedbackBridge();
const scopedMessage = useScopedMessage();
const pending = ref(false);
const isOpen = ref(false);

const localeOptions = [
  { key: 'zh-CN' as AppLocale, label: '简体中文' },
  { key: 'zh-TW' as AppLocale, label: '繁體中文' },
  { key: 'en-US' as AppLocale, label: 'English' },
];

const currentLocaleLabel = computed(() => {
  const found = localeOptions.find(item => item.key === currentAppLocale.value);
  return found?.label ?? '简体中文';
});

/** 切换语言 */
const handleSelect = async ({ key }: { key: string | number }): Promise<void> => {
  const target = String(key) as AppLocale;
  if (target === currentAppLocale.value || pending.value) {
    isOpen.value = false;
    return;
  }

  pending.value = true;
  isOpen.value = false;
  try {
    if (route.path === '/login') {
      await setAppLocale(target);
    } else {
      await requestLocaleReload(target, feedbackBridge);
    }
  } catch (error) {
    console.error('[i18n] 语言切换失败', error);
    scopedMessage.error(t('common.languageLoadFailed'));
  } finally {
    pending.value = false;
  }
};

const dropdownMenu = computed<NonNullable<DropdownProps['menu']>>(() => ({
  selectedKeys: [currentAppLocale.value],
  items: localeOptions.map(item => ({
    key: item.key,
    label: h('div', { class: 'locale-menu-item' }, [
      h('span', { class: 'item-label' }, item.label),
      item.key === currentAppLocale.value ? h(CheckOutlined, { class: 'check-icon' }) : null,
    ]),
  })),
  onClick: info => {
    void handleSelect({ key: info.key });
  },
}));

/** 跨标签页或底层失败错误捕获 */
const reportFailure = (): void => {
  scopedMessage.error(t('common.languageLoadFailed'));
};

onMounted(() => {
  if (initialLocaleFailed.value) {
    reportFailure();
  }
  window.addEventListener('app-locale-error', reportFailure);
});

onUnmounted(() => {
  window.removeEventListener('app-locale-error', reportFailure);
});
</script>

<template>
  <Dropdown
    v-model:open="isOpen"
    placement="bottomRight"
    :trigger="['click']"
    :disabled="pending"
    :menu="dropdownMenu"
    :styles="{ menu: { minWidth: '120px' } }"
  >
    <div
      class="action-item locale-dropdown-trigger"
      :class="{ 'is-open': isOpen, disabled: pending }"
      :title="currentLocaleLabel"
    >
      <LoadingOutlined v-if="pending" class="locale-icon spin" />
      <GlobalOutlined v-else class="locale-icon" />
      <span class="locale-text">{{ currentLocaleLabel }}</span>
      <DownOutlined class="arrow-icon" />
    </div>
  </Dropdown>
</template>

<style scoped lang="less">
@import './style.less';
</style>
