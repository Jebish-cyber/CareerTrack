(function registerContentExtractor() {
  if (globalThis.__careerTrackExtractorRegistered) return;
  globalThis.__careerTrackExtractorRegistered = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'EXTRACT_JOB') {
      return false;
    }

    try {
      const extractor = globalThis.CareerTrackExtractors;
      if (!extractor) {
        sendResponse({ ok: false, error: 'Extractor not initialized.' });
        return false;
      }

      const data = extractor.extractJobDetails(document, window.location.href);
      sendResponse({ ok: true, data });
    } catch (error) {
      sendResponse({
        ok: false,
        error: error?.message || 'Unable to inspect this page.',
      });
    }
    return false;
  });
})();
