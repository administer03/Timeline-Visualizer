export interface BrowserEnv {
  isIos: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isInAppBrowser: boolean;
  inAppName: string | null;
}

const IN_APP_PATTERNS: Array<{ regex: RegExp; name: string }> = [
  { regex: /Instagram/i, name: 'Instagram' },
  { regex: /\bLine\//i, name: 'LINE' },
  { regex: /FBAN|FBAV|FB_IAB|Messenger/i, name: 'Facebook' },
  { regex: /BytedanceWebview|TikTok|musical_ly/i, name: 'TikTok' },
  { regex: /MicroMessenger/i, name: 'WeChat' },
  { regex: /Barcelona|Threads/i, name: 'Threads' },
  { regex: /Twitter/i, name: 'X' },
  { regex: /Snapchat/i, name: 'Snapchat' },
];

export function detectBrowserEnv(
  ua?: string,
  platform?: string,
  maxTouchPoints?: number,
): BrowserEnv {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const userAgent = ua ?? nav?.userAgent ?? '';
  const plat = platform ?? nav?.platform ?? '';
  const touchPoints = maxTouchPoints ?? nav?.maxTouchPoints ?? 0;

  const isIos =
    /iPad|iPhone|iPod/i.test(userAgent) ||
    (plat === 'MacIntel' && touchPoints > 1);
  const isAndroid = /Android/i.test(userAgent);
  const isMobile = isIos || isAndroid;

  let inAppName: string | null = null;
  for (const { regex, name } of IN_APP_PATTERNS) {
    if (regex.test(userAgent)) {
      inAppName = name;
      break;
    }
  }

  if (!inAppName) {
    const isGenericAndroidWebView =
      isAndroid && (/; wv\)/i.test(userAgent) || /\bwv\b/i.test(userAgent));
    const isGenericIosWkWebView =
      isIos &&
      /AppleWebKit/i.test(userAgent) &&
      !/Safari/i.test(userAgent) &&
      !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent);

    if (isGenericAndroidWebView || isGenericIosWkWebView) {
      inAppName = 'In-App Browser';
    }
  }

  return {
    isIos,
    isAndroid,
    isMobile,
    isInAppBrowser: inAppName !== null,
    inAppName,
  };
}

export function buildAndroidExternalBrowserIntentUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const scheme = u.protocol.replace(/:$/, '');
    return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
  } catch {
    return null;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}
