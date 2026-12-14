const DEFAULT_API_BASE_URL = 'https://careertrack-yuht.onrender.com/api';
const DEFAULT_WEB_APP_URL = 'https://careertrack-lilac.vercel.app';

const isValidEndpointOverride = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.hostname.startsWith('your-careertrack-');
  } catch {
    return false;
  }
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['apiBaseUrl', 'webAppUrl'], (result) => {
    const updates = {};
    if (!isValidEndpointOverride(result?.apiBaseUrl)) {
      updates.apiBaseUrl = DEFAULT_API_BASE_URL;
    }
    if (!isValidEndpointOverride(result?.webAppUrl)) {
      updates.webAppUrl = DEFAULT_WEB_APP_URL;
    }
    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates);
    }
  });
});
