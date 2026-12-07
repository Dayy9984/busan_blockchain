// 콘텐츠 스크립트는 ES 모듈로 바로 못 띄우므로 확장 내부 모듈을 동적으로 불러온다.
(async () => {
  try {
    await import(chrome.runtime.getURL('src/content-main.js'));
  } catch (e) {
    console.warn('[잠깐] 콘텐츠 모듈 로드 실패', e);
  }
})();
