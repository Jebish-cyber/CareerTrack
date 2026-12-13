(function initPopup() {
  const api = globalThis.CareerTrackExtensionApi;
  const extractors = globalThis.CareerTrackExtractors;

  const authBadge = document.getElementById('auth-badge');
  const globalAlert = document.getElementById('global-alert');
  const pairSection = document.getElementById('pair-section');
  const pairForm = document.getElementById('pair-form');
  const pairingCodeInput = document.getElementById('pairing-code');
  const pairSubmitBtn = document.getElementById('pair-submit-btn');

  const captureSection = document.getElementById('capture-section');
  const extractBanner = document.getElementById('extract-banner');
  const captureForm = document.getElementById('capture-form');
  const companyInput = document.getElementById('company-name');
  const titleInput = document.getElementById('job-title');
  const locationInput = document.getElementById('job-location');
  const sourceInput = document.getElementById('source-website');
  const urlInput = document.getElementById('job-url');
  const descriptionInput = document.getElementById('job-description');
  const saveJobBtn = document.getElementById('save-job-btn');
  const disconnectBtn = document.getElementById('disconnect-btn');
  const openProfileLink = document.getElementById('open-profile-link');
  const openSavedJobsLink = document.getElementById('open-saved-jobs-link');

  let capturedAtIso = new Date().toISOString();
  let isSaving = false;
  let isPairing = false;

  const setAlert = (message, variant = 'error') => {
    if (!message) {
      globalAlert.textContent = '';
      globalAlert.className = 'alert hidden';
      return;
    }
    globalAlert.textContent = message;
    globalAlert.className = `alert alert-${variant}`;
  };

  const setBanner = (message, variant = 'info') => {
    if (!message) {
      extractBanner.textContent = '';
      extractBanner.className = 'banner hidden';
      return;
    }
    extractBanner.textContent = message;
    extractBanner.className = `banner banner-${variant}`;
  };

  const showUnauthenticatedView = (message = '') => {
    authBadge.textContent = 'Not connected';
    authBadge.className = 'status-pill status-disconnected';
    pairSection.classList.remove('hidden');
    captureSection.classList.add('hidden');
    if (message) setAlert(message, 'warning');
  };

  const showConnectedView = (user) => {
    authBadge.textContent = user?.name ? `Connected: ${user.name}` : 'Connected';
    authBadge.className = 'status-pill status-connected';
    pairSection.classList.add('hidden');
    captureSection.classList.remove('hidden');
  };

  const populateForm = (details) => {
    companyInput.value = details.companyName || '';
    titleInput.value = details.jobTitle || '';
    locationInput.value = details.location || '';
    sourceInput.value = details.sourceWebsite || 'Company Website';
    urlInput.value = details.jobUrl || '';
    descriptionInput.value = details.description || '';
    capturedAtIso = details.capturedAt || new Date().toISOString();

    if (details.unsupported) {
      setBanner(
        'Unsupported browser page. Enter job details manually to save a listing.',
        'warning'
      );
    } else if (!details.detected) {
      setBanner(
        'No job listing detected automatically. You can enter or edit details below.',
        'warning'
      );
    } else {
      setBanner(
        `Pre-filled from ${details.sourceWebsite || 'page'}. Review details before saving.`,
        'info'
      );
    }
  };

  const extractFromActiveTab = async () => {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const tabUrl = activeTab?.url || '';

      if (!activeTab?.id || extractors.isUnsupportedUrl(tabUrl)) {
        populateForm(extractors.extractJobDetails(document, tabUrl));
        return;
      }

      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['utils/extractors.js', 'content/content.js'],
      });

      const response = await chrome.tabs.sendMessage(activeTab.id, { type: 'EXTRACT_JOB' });
      if (response?.ok && response.data) {
        populateForm(response.data);
      } else {
        populateForm({
          detected: false,
          unsupported: false,
          companyName: '',
          jobTitle: '',
          location: '',
          description: '',
          jobUrl: tabUrl,
          sourceWebsite: extractors.detectSourceWebsite(tabUrl),
          capturedAt: new Date().toISOString(),
        });
      }
    } catch {
      populateForm({
        detected: false,
        unsupported: false,
        companyName: '',
        jobTitle: '',
        location: '',
        description: '',
        jobUrl: '',
        sourceWebsite: 'Company Website',
        capturedAt: new Date().toISOString(),
      });
    }
  };

  const initialize = async () => {
    setAlert('');
    try {
      const session = await api.getSession();
      if (session?.webAppUrl) {
        if (openProfileLink) openProfileLink.href = `${session.webAppUrl}/profile`;
        if (openSavedJobsLink) openSavedJobsLink.href = `${session.webAppUrl}/saved-jobs`;
      }
      const status = await api.checkConnection();
      if (!status.connected) {
        showUnauthenticatedView();
        return;
      }
      showConnectedView(status.user);
      await extractFromActiveTab();
    } catch (error) {
      if (error.code === 'BACKEND_UNAVAILABLE') {
        const session = await api.getSession();
        if (session.token) {
          showConnectedView(session.user);
          await extractFromActiveTab();
        } else {
          showUnauthenticatedView();
        }
        setAlert(error.message, 'error');
        return;
      }
      if (error.status === 401) {
        showUnauthenticatedView('Extension session expired or revoked. Please pair again.');
        return;
      }
      showUnauthenticatedView();
      setAlert(error.message || 'Unable to verify CareerTrack connection.', 'error');
    }
  };

  pairForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isPairing) return;

    const code = pairingCodeInput.value.trim();
    if (!code) {
      setAlert('Please enter your pairing code from CareerTrack Profile Settings.', 'error');
      return;
    }

    isPairing = true;
    pairSubmitBtn.disabled = true;
    pairSubmitBtn.textContent = 'Connecting...';
    setAlert('');

    try {
      const result = await api.pairExtension({ code, deviceName: 'Chrome Extension' });
      pairingCodeInput.value = '';
      showConnectedView(result.user);
      setAlert('Connected to CareerTrack!', 'success');
      await extractFromActiveTab();
    } catch (error) {
      setAlert(error.message || 'Invalid or expired pairing code.', 'error');
    } finally {
      isPairing = false;
      pairSubmitBtn.disabled = false;
      pairSubmitBtn.textContent = 'Connect Account';
    }
  });

  captureForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isSaving) return;

    const companyName = companyInput.value.trim();
    const jobTitle = titleInput.value.trim();
    const location = locationInput.value.trim();
    const sourceWebsite = sourceInput.value.trim() || 'Company Website';
    const jobUrl = urlInput.value.trim();
    const description = descriptionInput.value.trim();

    if (!companyName) {
      setAlert('Company name is required before saving.', 'error');
      companyInput.focus();
      return;
    }

    if (!jobTitle) {
      setAlert('Job title is required before saving.', 'error');
      titleInput.focus();
      return;
    }

    isSaving = true;
    saveJobBtn.disabled = true;
    saveJobBtn.textContent = 'Saving...';
    setAlert('');

    try {
      await api.saveJob({
        companyName,
        jobTitle,
        location,
        sourceWebsite,
        jobUrl,
        description,
        capturedAt: capturedAtIso,
      });
      setAlert('Job saved to CareerTrack Saved Jobs!', 'success');
    } catch (error) {
      if (error.status === 401) {
        showUnauthenticatedView('Your extension access was revoked or expired. Please reconnect.');
        return;
      }
      if (error.status === 409) {
        setAlert(error.message || 'This job listing is already saved in CareerTrack.', 'warning');
        return;
      }
      setAlert(error.message || 'Failed to save job listing. Your changes were preserved.', 'error');
    } finally {
      isSaving = false;
      saveJobBtn.disabled = false;
      saveJobBtn.textContent = 'Save to CareerTrack';
    }
  });

  disconnectBtn.addEventListener('click', async () => {
    setAlert('');
    try {
      await api.disconnectExtension();
    } catch {
      // Local token cleared regardless in disconnectExtension finally block
    }
    showUnauthenticatedView('Extension disconnected.');
  });

  initialize();
})();
