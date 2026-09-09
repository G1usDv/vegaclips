import { useEffect, useRef } from 'react';
type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}
export function Turnstile({
  siteKey,
  onToken,
}: {
  siteKey: string;
  onToken: (token: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let widget: string | undefined;
    let active = true;
    const render = () => {
      if (active && container.current && window.turnstile)
        widget = window.turnstile.render(container.current, {
          sitekey: siteKey,
          theme: 'dark',
          action: 'submit-clip',
          callback: onToken,
          'expired-callback': () => onToken(''),
          'error-callback': () => onToken(''),
        });
    };
    let script = document.getElementById(
      'turnstile-api',
    ) as HTMLScriptElement | null;
    if (window.turnstile) render();
    else {
      if (!script) {
        script = document.createElement('script');
        script.id = 'turnstile-api';
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', render);
    }
    return () => {
      active = false;
      script?.removeEventListener('load', render);
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [siteKey, onToken]);
  return <div className="captcha-wrap" ref={container} />;
}
