import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  LogOut,
  Mail,
  Puzzle,
  ShieldCheck,
  Trash2,
  Unplug,
  User,
} from 'lucide-react';
import Card from '../../components/common/Card';
import ErrorMessage from '../../components/common/ErrorMessage';
import ChromeExtensionSection from '../../components/extension/ChromeExtensionSection';
import useAuth from '../../hooks/useAuth';
import useToast from '../../hooks/useToast';
import {
  createPairingCode,
  getExtensionTokens,
  revokeExtensionToken,
} from '../../services/extensionService';
import {
  disconnectGmail,
  getGmailAuthUrl,
  getGmailStatus,
} from '../../services/gmailService';
import { formatDate, getErrorMessage, getInitials } from '../../utils/formatters';
import { validateProfileForm } from '../../utils/validators';

function ProfilePage() {
  const { user, updateProfile, logout } = useAuth();
  const toast = useToast();

  const [values, setValues] = useState({
    name: user?.name || '',
    email: user?.email || '',
  });
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [pairingCode, setPairingCode] = useState('');
  const [pairingExpiresAt, setPairingExpiresAt] = useState('');
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [extensionTokens, setExtensionTokens] = useState([]);
  const [isLoadingTokens, setIsLoadingTokens] = useState(true);
  const [revokingId, setRevokingId] = useState(null);
  const [extensionError, setExtensionError] = useState('');

  const [gmailStatus, setGmailStatus] = useState({
    configured: true,
    connected: false,
    status: 'disconnected',
    gmailEmail: '',
    lastSyncedAt: null,
  });
  const [isLoadingGmail, setIsLoadingGmail] = useState(true);
  const [isGmailActionLoading, setIsGmailActionLoading] = useState(false);
  const [gmailError, setGmailError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    getExtensionTokens({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setExtensionTokens(data.tokens || []);
        }
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setExtensionError(getErrorMessage(err, 'Unable to load connected extensions.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingTokens(false);
        }
      });

    getGmailStatus({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setGmailStatus(data);
        }
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setGmailError(getErrorMessage(err, 'Unable to load Gmail status.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingGmail(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleConnectGmail = async () => {
    setIsGmailActionLoading(true);
    setGmailError('');
    try {
      const data = await getGmailAuthUrl();
      window.location.assign(data.authUrl);
    } catch (error) {
      setGmailError(getErrorMessage(error, 'Unable to start Gmail authorization.'));
      setIsGmailActionLoading(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setIsGmailActionLoading(true);
    setGmailError('');
    try {
      await disconnectGmail();
      setGmailStatus((prev) => ({
        ...prev,
        connected: false,
        status: 'disconnected',
        gmailEmail: '',
        lastSyncedAt: null,
      }));
      toast.success('Gmail disconnected successfully.');
    } catch (error) {
      setGmailError(getErrorMessage(error, 'Unable to disconnect Gmail.'));
    } finally {
      setIsGmailActionLoading(false);
    }
  };

  const handleGeneratePairingCode = async () => {
    setIsGeneratingCode(true);
    setExtensionError('');
    setCopiedCode(false);
    try {
      const data = await createPairingCode();
      setPairingCode(data.code);
      setPairingExpiresAt(data.expiresAt || '');
      toast.success('One-time pairing code generated (valid for 5 minutes).');
    } catch (error) {
      setExtensionError(getErrorMessage(error, 'Unable to generate pairing code.'));
    } finally {
      setIsGeneratingCode(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode);
      setCopiedCode(true);
      toast.success('Pairing code copied to clipboard.');
    } catch {
      toast.error('Copy failed. Please copy the code manually.');
    }
  };

  const handleRevokeToken = async (tokenId) => {
    setRevokingId(tokenId);
    setExtensionError('');
    try {
      await revokeExtensionToken(tokenId);
      setExtensionTokens((prev) => prev.filter((item) => item.id !== tokenId));
      toast.success('Extension access revoked.');
    } catch (error) {
      setExtensionError(getErrorMessage(error, 'Unable to revoke extension access.'));
    } finally {
      setRevokingId(null);
    }
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (feedback.message) {
      setFeedback({ type: '', message: '' });
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validateProfileForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    setFeedback({ type: '', message: '' });
    try {
      await updateProfile({
        name: values.name.trim(),
        email: values.email.trim(),
      });
      setFeedback({
        type: 'success',
        message: 'Profile updated successfully.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(
          error,
          'Unable to update profile. Please try again.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await logout();
  };

  const inputClass = (field) =>
    `w-full rounded-lg border bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 ${
      errors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20'
    }`;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card>
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-900 text-xl font-bold text-white shadow-sm">
              {getInitials(user?.name)}
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {user?.name || 'User'}
              </h2>
              <p className="text-sm text-slate-500">{user?.email || ''}</p>
              {user?.createdAt && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Member since {formatDate(user.createdAt)}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" />
            {isLoggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </div>
      </Card>

      <Card
        title="Profile Information"
        subtitle="Manage your personal account details"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <ErrorMessage
            variant={feedback.type === 'success' ? 'success' : 'error'}
            message={feedback.message}
            onDismiss={() => setFeedback({ type: '', message: '' })}
          />

          <div>
            <label
              htmlFor="profile-name"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-name"
                name="name"
                type="text"
                value={values.name}
                onChange={handleChange}
                className={inputClass('name')}
              />
            </div>
            {errors.name && (
              <p className="mt-1 text-xs text-rose-600">{errors.name}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="profile-email"
                name="email"
                type="email"
                value={values.email}
                onChange={handleChange}
                className={inputClass('email')}
              />
            </div>
            {errors.email && (
              <p className="mt-1 text-xs text-rose-600">{errors.email}</p>
            )}
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? 'Saving changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Card>

      <ChromeExtensionSection />

      <Card
        title="Chrome Extension Connection"
        subtitle="Pair the CareerTrack browser extension using a one-time 5-minute code without exposing your web session cookie"
      >
        <div className="space-y-5">
          <ErrorMessage
            message={extensionError}
            onDismiss={() => setExtensionError('')}
          />

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Puzzle className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Pair New Extension
                </p>
                <p className="text-xs text-slate-600">
                  Generate a one-time code and paste it into the CareerTrack extension popup.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGeneratePairingCode}
              disabled={isGeneratingCode}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {isGeneratingCode ? 'Generating...' : 'Generate Pairing Code'}
            </button>
          </div>

          {pairingCode && (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-medium tracking-wide text-blue-700 uppercase">
                  One-Time Pairing Code
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-slate-900">
                  {pairingCode}
                </p>
                {pairingExpiresAt && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    Valid for 5 minutes (single use).
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 self-start rounded-lg border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 sm:self-auto"
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Code
                  </>
                )}
              </button>
            </div>
          )}

          <div>
            <h3 className="mb-2.5 text-sm font-semibold text-slate-900">
              Connected Extensions
            </h3>
            {isLoadingTokens ? (
              <p className="text-xs text-slate-500">Checking connected extensions...</p>
            ) : extensionTokens.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500">
                No Chrome extensions currently connected to your account.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {extensionTokens.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Connected {formatDate(item.createdAt)}
                        {item.lastUsedAt ? ` · Last used ${formatDate(item.lastUsedAt)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeToken(item.id)}
                      disabled={revokingId === item.id}
                      className="inline-flex items-center gap-1.5 self-start rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 sm:self-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {revokingId === item.id ? 'Revoking...' : 'Revoke'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <Card
        title="Gmail Integration"
        subtitle="Connect Gmail with read-only permissions to detect and review job application confirmation emails"
      >
        <div className="space-y-4">
          <ErrorMessage
            message={gmailError}
            onDismiss={() => setGmailError('')}
          />

          <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {isLoadingGmail
                    ? 'Checking Gmail connection...'
                    : gmailStatus.connected
                    ? `Connected: ${gmailStatus.gmailEmail}`
                    : gmailStatus.status === 'revoked' || gmailStatus.status === 'expired'
                    ? 'Gmail authorization expired or revoked'
                    : 'Not connected'}
                </p>
                <p className="text-xs text-slate-600">
                  {gmailStatus.lastSyncedAt
                    ? `Last synced ${formatDate(gmailStatus.lastSyncedAt)}`
                    : 'Only job application metadata is extracted after your review.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {gmailStatus.connected ? (
                <>
                  <Link
                    to="/gmail"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Open Gmail Review
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleDisconnectGmail}
                    disabled={isGmailActionLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    {isGmailActionLoading ? 'Disconnecting...' : 'Disconnect Gmail'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectGmail}
                  disabled={isGmailActionLoading || isLoadingGmail || !gmailStatus.configured}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Mail className="h-4 w-4" />
                  {isGmailActionLoading ? 'Redirecting...' : 'Connect Gmail'}
                </button>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default ProfilePage;
