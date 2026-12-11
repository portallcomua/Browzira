import React, { useEffect, useRef } from 'react';

export interface ElectronWebviewElement extends HTMLElement {
  src: string;
  loadURL: (url: string) => Promise<void>;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getURL: () => string;
  getTitle: () => string;
}

interface DesktopWebViewProps {
  tabId: string;
  initialUrl: string;
  visible: boolean;
  registerWebview: (tabId: string, el: ElectronWebviewElement | null) => void;
  onLoadingChange: (tabId: string, loading: boolean, loadMs?: number) => void;
  onNavigate: (tabId: string, url: string, title: string, canBack: boolean, canForward: boolean) => void;
  onTitleChange: (tabId: string, title: string) => void;
}

export function DesktopWebView({
  tabId,
  initialUrl,
  visible,
  registerWebview,
  onLoadingChange,
  onNavigate,
  onTitleChange,
}: DesktopWebViewProps) {
  const ref = useRef<ElectronWebviewElement | null>(null);
  const startTimeRef = useRef<number>(performance.now());

  useEffect(() => {
    const el = ref.current;
    registerWebview(tabId, el);
    if (!el) return;

    const handleStart = () => {
      startTimeRef.current = performance.now();
      onLoadingChange(tabId, true);
    };

    const handleStop = () => {
      const elapsed = Math.max(1, Math.round(performance.now() - startTimeRef.current));
      onLoadingChange(tabId, false, elapsed);
      try {
        onNavigate(
          tabId,
          el.getURL(),
          el.getTitle() || el.getURL(),
          el.canGoBack(),
          el.canGoForward()
        );
      } catch {
        // ignore if not ready
      }
    };

    const handleTitle = (e: Event) => {
      const title = (e as Event & { title?: string }).title;
      if (title) onTitleChange(tabId, title);
    };

    const handleNav = (e: Event) => {
      const url = (e as Event & { url?: string }).url;
      if (!url) return;
      try {
        onNavigate(tabId, url, el.getTitle() || url, el.canGoBack(), el.canGoForward());
      } catch {
        onNavigate(tabId, url, url, false, false);
      }
    };

    el.addEventListener('did-start-loading', handleStart);
    el.addEventListener('did-stop-loading', handleStop);
    el.addEventListener('page-title-updated', handleTitle);
    el.addEventListener('did-navigate', handleNav);
    el.addEventListener('did-navigate-in-page', handleNav);

    return () => {
      el.removeEventListener('did-start-loading', handleStart);
      el.removeEventListener('did-stop-loading', handleStop);
      el.removeEventListener('page-title-updated', handleTitle);
      el.removeEventListener('did-navigate', handleNav);
      el.removeEventListener('did-navigate-in-page', handleNav);
      registerWebview(tabId, null);
    };
  }, [tabId, registerWebview, onLoadingChange, onNavigate, onTitleChange]);

  return (
    <div className={visible ? 'h-full w-full flex' : 'hidden'}>
      {React.createElement('webview', {
        ref,
        src: initialUrl,
        allowpopups: 'true',
        style: { width: '100%', height: '100%', display: 'flex', flex: 1 },
      })}
    </div>
  );
}
