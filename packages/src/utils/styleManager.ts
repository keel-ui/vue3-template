/** 只管理门户分配给当前应用的 VXE 样式。挂载时重新启用，卸载时撤销监听。 */
export function manageApplicationStyles(appName: string, container: Element | ShadowRoot): () => void {
  const setEnabled = (enabled: boolean) => {
    for (const style of container.querySelectorAll('style')) {
      if (/vxe-(?:table|ui|grid|cell|body|header)/.test(style.textContent ?? '')) style.disabled = !enabled;
    }
  };
  const onActivation = (event: Event) => {
    if ((event as CustomEvent<{ appName?: string }>).detail?.appName === appName)
      setEnabled(event.type === 'qiankun-app-activate');
  };
  setEnabled(true);
  window.addEventListener('qiankun-app-activate', onActivation);
  window.addEventListener('qiankun-app-deactivate', onActivation);
  return () => {
    window.removeEventListener('qiankun-app-activate', onActivation);
    window.removeEventListener('qiankun-app-deactivate', onActivation);
    setEnabled(false);
  };
}
