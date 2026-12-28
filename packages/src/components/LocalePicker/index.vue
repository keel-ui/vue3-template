<script setup lang="ts">
import { computed, h } from 'vue';
import { useI18n } from 'vue-i18n';
import { Dropdown, type DropdownProps } from 'antdv-next';
import { GlobalOutlined, CheckOutlined } from '@antdv-next/icons';
import { setAppLocale, type AppLocale, SUPPORTED_LOCALES } from '@/locales';

defineOptions({ name: 'LocalePicker' });

const { locale } = useI18n();

const localeOptions = [
  { key: 'zh-CN' as const, label: '简体中文' },
  { key: 'zh-TW' as const, label: '繁體中文' },
  { key: 'en-US' as const, label: 'English' },
];

const currentLocale = computed(() => locale.value as AppLocale);

const currentLocaleLabel = computed(() => {
  const found = localeOptions.find(item => item.key === currentLocale.value);
  return found?.label ?? '简体中文';
});

const handleSelect = async ({ key }: { key: string | number }) => {
  const target = String(key) as AppLocale;
  if (target === currentLocale.value || !(SUPPORTED_LOCALES as readonly string[]).includes(target)) {
    return;
  }
  await setAppLocale(target);
};

const dropdownMenu = computed<NonNullable<DropdownProps['menu']>>(() => ({
  selectedKeys: [currentLocale.value],
  items: localeOptions.map(item => ({
    key: item.key,
    label: h('div', { class: 'locale-menu-item' }, [
      h('span', null, item.label),
      item.key === currentLocale.value ? h(CheckOutlined, { class: 'check-icon' }) : null,
    ]),
  })),
  onClick: info => {
    void handleSelect({ key: info.key });
  },
}));
</script>

<template>
  <Dropdown placement="bottomRight" :trigger="['click']" :menu="dropdownMenu">
    <div class="locale-picker-btn" :title="currentLocaleLabel">
      <GlobalOutlined class="locale-icon" />
      <span class="locale-label">{{ currentLocaleLabel }}</span>
    </div>
  </Dropdown>
</template>

<style scoped lang="less">
.locale-picker-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  height: 100%;
  cursor: pointer;
  font-size: 14px;
  color: var(--keel-text-secondary);
  transition: all 0.3s;

  &:hover {
    color: var(--keel-color-primary-6);
    background: var(--keel-bg-hover);
  }

  .locale-icon {
    font-size: 16px;
  }

  .locale-label {
    user-select: none;
  }
}

.locale-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-width: 90px;

  .check-icon {
    color: var(--keel-color-primary-6);
    margin-left: 12px;
  }
}
</style>
