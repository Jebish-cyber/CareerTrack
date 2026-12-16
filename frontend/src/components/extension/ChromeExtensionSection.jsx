import { useContext, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Puzzle,
  ShieldCheck,
} from 'lucide-react';
import ToastContext from '../../context/toastContextObject';
import {
  EXTENSION_DESCRIPTION,
  EXTENSION_DOWNLOAD_PATH,
  EXTENSION_NAME,
  EXTENSION_VERSION,
  EXTENSION_ZIP_FILENAME,
} from '../../constants/extension';
import Card from '../common/Card';

const INSTALL_STEPS = [
  {
    title: 'Download the ZIP',
    description: `Click Download Extension above to save ${EXTENSION_ZIP_FILENAME}.`,
  },
  {
    title: 'Extract it',
    description:
      'Unzip the archive to a folder on your computer. Keep manifest.json at the root of the extracted folder.',
  },
  {
    title: 'Open chrome://extensions',
    description: 'Open a new Chrome tab and navigate to chrome://extensions.',
    hasCopyExtensionsUrl: true,
  },
  {
    title: 'Enable Developer mode',
    description:
      'Toggle on Developer mode in the top-right corner of the Extensions page.',
  },
  {
    title: 'Click Load unpacked and select the extracted folder',
    description:
      'Select the extracted folder containing manifest.json, then pair it using a one-time code from Profile Settings.',
  },
];

/**
 * Displays the CareerTrack Chrome Extension download action, version from manifest.json,
 * and step-by-step unpacked installation instructions.
 */
function ChromeExtensionSection() {
  const toast = useContext(ToastContext);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyExtensionsUrl = async () => {
    try {
      await navigator.clipboard.writeText('chrome://extensions');
      setCopiedUrl(true);
      toast?.success('Copied chrome://extensions to clipboard.');
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      toast?.error('Copy failed. Please type chrome://extensions in Chrome.');
    }
  };

  return (
    <Card
      title="CareerTrack Chrome Extension"
      subtitle="Save job listings from LinkedIn, Naukri, and company career pages directly to your workspace"
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="extension-version-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
          >
            v{EXTENSION_VERSION}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Manifest V3
          </span>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-blue-400 shadow-xs">
              <Puzzle className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {EXTENSION_NAME}
                </p>
                <span className="text-xs font-medium text-slate-500">
                  Version {EXTENSION_VERSION}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {EXTENSION_DESCRIPTION}
              </p>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                Package: <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">{EXTENSION_ZIP_FILENAME}</code>
              </p>
            </div>
          </div>

          <a
            href={EXTENSION_DOWNLOAD_PATH}
            download={EXTENSION_ZIP_FILENAME}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <Download className="h-4 w-4" />
            Download Extension
          </a>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h4 className="text-sm font-semibold text-slate-900">
            Installation Instructions
          </h4>
          <p className="mt-0.5 text-xs text-slate-500">
            Install the extension in Google Chrome or any Chromium browser in under a minute:
          </p>

          <ol className="mt-4 space-y-3">
            {INSTALL_STEPS.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-700 ring-1 ring-blue-200">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-slate-900">
                      {step.title}
                    </p>
                    {step.hasCopyExtensionsUrl && (
                      <button
                        type="button"
                        onClick={handleCopyExtensionsUrl}
                        aria-label="Copy chrome://extensions URL"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3 text-slate-500" />
                            Copy URL
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  );
}

export default ChromeExtensionSection;
