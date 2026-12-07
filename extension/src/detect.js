// 사이트 선택자가 깨져도 예외를 삼키고, 응답 길이 증가로 생성 중을 추정한다.

export const SITES = {
  chatgpt: {
    id: 'chatgpt',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    stop: [
      'button[data-testid="stop-button"]',
      'button[data-testid="stop-generating-button"]',
      'button[aria-label="Stop streaming"]',
      'button[aria-label="Stop generating"]',
      'button[aria-label="Stop"]',
      'button[aria-label="중지"]',
      'button[aria-label="응답 중지"]',
      'button[aria-label*="Stop"]',
      'button[aria-label*="중지"]',
      '[data-testid="stop-button"]',
    ],
    composer: [
      '#prompt-textarea',
      'div#prompt-textarea[contenteditable="true"]',
      'textarea#prompt-textarea',
      'div.ProseMirror[contenteditable="true"]',
      'form textarea',
    ],
    send: [
      'button[data-testid="send-button"]',
      'button[data-testid="composer-send-button"]',
      'button[data-testid="fruitjuice-send-button"]',
      'button[aria-label="Send prompt"]',
      'button[aria-label="Send message"]',
      'button[aria-label="전송"]',
      'button[aria-label*="Send"]',
    ],
    response: [
      '[data-message-author-role="assistant"]',
      'article[data-turn="assistant"]',
      '[data-testid="conversation-turn-assistant"]',
      '.agent-turn',
    ],
  },
  claude: {
    id: 'claude',
    hosts: ['claude.ai'],
    stop: [
      'button[aria-label="Stop response"]',
      'button[aria-label="Stop Response"]',
      'button[aria-label="Stop"]',
      'button[aria-label="중지"]',
      'button[aria-label="응답 중지"]',
      'button[aria-label*="Stop"]',
      'button[aria-label*="중지"]',
      'button[data-testid="stop-button"]',
      '[data-is-streaming="true"]',
    ],
    composer: [
      'div.ProseMirror[contenteditable="true"]',
      'fieldset div[contenteditable="true"]',
      'div[contenteditable="true"][enterkeyhint="enter"]',
      'form textarea',
    ],
    send: [
      'button[aria-label="Send message"]',
      'button[aria-label="Send Message"]',
      'button[aria-label="메시지 보내기"]',
      'button[aria-label="전송"]',
      'button[aria-label*="Send"]',
      'button[data-testid="send-button"]',
    ],
    response: [
      '[data-is-streaming]',
      '[data-testid="assistant-message"]',
      '.font-claude-message',
      '[data-testid="chat-message-assistant"]',
    ],
  },
  gemini: {
    id: 'gemini',
    hosts: ['gemini.google.com'],
    stop: [
      'button[aria-label="Stop response"]',
      'button[aria-label*="Stop"]',
      'button[aria-label*="중지"]',
      'button[aria-label*="생성 중지"]',
      'button[aria-label="중지"]',
      'button[data-testid="stop-button"]',
      'mat-icon[fonticon="stop"]',
      'mat-icon[data-mat-icon-name="stop"]',
      'button mat-icon[fonticon="stop"]',
    ],
    composer: [
      'rich-textarea .ql-editor',
      'div.ql-editor[contenteditable="true"]',
      'rich-textarea div[contenteditable="true"]',
      'textarea',
    ],
    send: [
      'button[aria-label="Send message"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="보내기"]',
      'button[aria-label="전송"]',
      'button.send-button',
      '.send-button-container button',
    ],
    response: [
      'message-content.model-response-text',
      'message-content',
      '.model-response-text',
      '.response-container',
    ],
  },
};

export function siteForHost(host) {
  const name = String(host || '').toLowerCase().replace(/\.$/, '');
  for (const site of Object.values(SITES)) {
    if (site.hosts.some((h) => name === h || name.endsWith(`.${h}`))) return site;
  }
  return null;
}

export function allMatches(root, selectors) {
  if (!root || typeof root.querySelectorAll !== 'function' || !Array.isArray(selectors)) return [];
  const out = [];
  for (const sel of selectors) {
    try {
      for (const el of root.querySelectorAll(sel)) out.push(el);
    } catch {
      // 깨진 선택자는 건너뛴다.
    }
  }
  return out;
}

export function isShown(el) {
  try {
    if (!el || typeof el !== 'object') return false;
    if (el.hidden === true) return false;
    const aria = el.getAttribute?.('aria-hidden');
    if (aria === 'true') return false;
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function findShown(root, selectors) {
  for (const el of allMatches(root, selectors)) {
    if (isShown(el)) return el;
  }
  return null;
}

export function readText(el) {
  try {
    if (!el) return '';
    if (typeof el.value === 'string') return el.value;
    if (typeof el.innerText === 'string' && el.innerText) return el.innerText;
    if (typeof el.textContent === 'string') return el.textContent;
  } catch {
    // 읽기 실패는 빈 문자열.
  }
  return '';
}

export function lastTextLength(root, selectors) {
  try {
    const nodes = allMatches(root, selectors);
    if (!nodes.length) return 0;
    return readText(nodes[nodes.length - 1]).length;
  } catch {
    return 0;
  }
}

export function nextGrowthStreak(prevStreak, prevLen, nextLen) {
  if (prevLen == null) return 0;
  const prev = Number(prevLen);
  const next = Number(nextLen);
  if (!Number.isFinite(prev) || !Number.isFinite(next)) return 0;
  if (next > prev) return (Number(prevStreak) || 0) + 1;
  return 0;
}

export function generatingFromSignals({ stopVisible, grewStreak }) {
  if (stopVisible) return { generating: true, reason: 'stop' };
  if ((grewStreak || 0) >= 2) return { generating: true, reason: 'growth' };
  return { generating: false, reason: 'idle' };
}

export function isSubmitKey(event) {
  if (!event || event.isComposing || event.keyCode === 229) return false;
  if (event.key !== 'Enter') return false;
  if (event.shiftKey) return false;
  return true;
}

export function matchesAnySelector(node, selectors) {
  let el = node;
  try {
    if (el && el.nodeType && el.nodeType !== 1) el = el.parentElement;
  } catch {
    return false;
  }
  if (!el || typeof el.closest !== 'function' || !Array.isArray(selectors)) return false;
  for (const sel of selectors) {
    try {
      if (el.closest(sel)) return true;
    } catch {
      // 깨진 선택자는 건너뛴다.
    }
  }
  return false;
}
