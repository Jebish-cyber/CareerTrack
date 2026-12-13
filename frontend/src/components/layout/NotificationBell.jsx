import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Bell, Check, CheckCheck } from 'lucide-react';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService';

const TYPE_BADGE_MAP = {
  upcoming_interview: 'bg-violet-50 text-violet-700 border-violet-200',
  upcoming_assessment: 'bg-amber-50 text-amber-700 border-amber-200',
  followup_reminder: 'bg-blue-50 text-blue-700 border-blue-200',
  new_application_confirmation: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  gmail_sync_failure: 'bg-rose-50 text-rose-700 border-rose-200',
};

const TYPE_LABEL_MAP = {
  upcoming_interview: 'Interview',
  upcoming_assessment: 'Assessment',
  followup_reminder: 'Follow-up',
  new_application_confirmation: 'Gmail Confirmation',
  gmail_sync_failure: 'Sync Alert',
};

function NotificationBell() {
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const loadNotifications = useCallback(async ({ signal } = {}) => {
    try {
      const data = await getNotifications({ limit: 20 }, { signal });
      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch (err) {
      if (axios.isCancel(err) || err?.code === 'ERR_CANCELED') return;
      // Silently ignore background notification polling errors
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getNotifications({ limit: 20 }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setNotifications(data.notifications || []);
        setUnreadCount(Number(data.unreadCount) || 0);
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED') return;
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const handleToggle = async () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      setIsLoading(true);
      await loadNotifications();
      setIsLoading(false);
    }
  };

  const handleMarkRead = async (item, e) => {
    e?.stopPropagation();
    if (item.isRead) return;
    try {
      const data = await markNotificationRead(item._id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
      );
      setUnreadCount(Number(data.unreadCount) || 0);
    } catch {
      // Ignore transient error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore transient error
    }
  };

  const handleItemClick = async (item) => {
    if (!item.isRead) {
      await handleMarkRead(item);
    }
    setIsOpen(false);
    if (item.link) {
      navigate(item.link);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        aria-expanded={isOpen}
        className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-notifications-badge"
            className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="region"
          aria-label="Notifications panel"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
              <p className="text-xs text-slate-500">
                {unreadCount} unread notification{unreadCount === 1 ? '' : 's'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {isLoading && notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                No notifications yet. Reminders and automation updates will appear here.
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item._id}
                  onClick={() => handleItemClick(item)}
                  className={`flex cursor-pointer items-start justify-between gap-2 px-4 py-3 transition hover:bg-slate-50 ${
                    item.isRead ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          TYPE_BADGE_MAP[item.type] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {TYPE_LABEL_MAP[item.type] || 'Update'}
                      </span>
                      {!item.isRead && (
                        <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                      )}
                    </div>
                    <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-600">{item.message}</p>
                  </div>

                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={(e) => handleMarkRead(item, e)}
                      aria-label={`Mark "${item.title}" as read`}
                      className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
