<script setup lang="ts">
import { computed, h, type Component } from 'vue';
import { RouterLink } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';
import { Menu, type MenuItemType, type MenuProps } from 'antdv-next';
import { useI18n } from 'vue-i18n';

interface Props {
  routes: RouteRecordRaw[];
  selectedKeys?: string[];
  theme?: 'dark' | 'light';
  mode?: 'horizontal' | 'vertical' | 'inline';
}

const props = withDefaults(defineProps<Props>(), {
  selectedKeys: () => [],
  theme: 'dark',
  mode: 'horizontal',
});

const { t, te } = useI18n();

const resolveMenuPath = (path: string, parentPath = '') => {
  if (path.startsWith('/')) return path;
  const normalizedParent = parentPath.endsWith('/') ? parentPath.slice(0, -1) : parentPath;
  return `${normalizedParent}/${path}`;
};

/**
 * 解析路由项国际化标题，优先取 i18nKey，若不存在或未配置则取 title。
 * @param route 路由记录
 */
const resolveRouteTitle = (route: RouteRecordRaw): string => {
  const i18nKey = route.meta?.i18nKey as string | undefined;
  if (i18nKey && te(i18nKey)) {
    return t(i18nKey);
  }
  const title = (route.meta?.title as string) || '';
  if (title && te(title)) {
    return t(title);
  }
  return title;
};

type MenuItems = NonNullable<MenuProps['items']>;

/** 将 Vue Router 路由记录递归转换为 Antdv Next Menu items。 */
const transformRoutesToItems = (routes: RouteRecordRaw[], parentPath = ''): MenuItems => {
  return routes
    .filter(
      route =>
        (!route.redirect || (route.children && route.children.length > 0)) && (route.meta?.title || route.meta?.i18nKey)
    )
    .map(route => {
      const fullPath = resolveMenuPath(route.path, parentPath);
      const children = route.children?.length ? transformRoutesToItems(route.children, fullPath) : undefined;

      const key = (route.name as string) || route.path;
      const displayTitle = resolveRouteTitle(route);

      const label = children || !route.path ? displayTitle : h(RouterLink, { to: fullPath }, () => displayTitle);

      const routeIcon = route.meta?.icon as Component | undefined;
      const icon = routeIcon ? () => h(routeIcon) : undefined;

      if (children?.length) {
        return {
          key,
          label,
          title: displayTitle,
          icon,
          children,
        };
      }

      const leaf: MenuItemType = {
        key,
        label,
        title: displayTitle,
        icon,
      };
      return leaf;
    });
};

const menuItems = computed<MenuItems>(() => transformRoutesToItems(props.routes));
</script>

<template>
  <Menu :selected-keys="selectedKeys" :theme="theme" :mode="mode" :items="menuItems" class="recursive-menu" />
</template>

<style scoped lang="less">
.recursive-menu {
  background: transparent;
  border-bottom: none;
  line-height: 64px;

  :deep([class*='-menu-item']),
  :deep([class*='-menu-submenu-title']) {
    padding: 0 16px;

    &:hover {
      color: v-bind('theme === "dark" ? "var(--text-color-inverse)" : "var(--keel-color-primary-6)"');
    }
  }

  :deep([class*='-menu-item-selected']) {
    font-weight: 500;
  }
}
</style>
