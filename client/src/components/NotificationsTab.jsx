import React, { useEffect, useState } from 'react';
import { Card, CardHead, Button, Badge, PageLoading } from './ui.jsx';
import Icon from './Icon.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';

export default function NotificationsTab() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [preferences, setPreferences] = useState([]);
  const [savingKey, setSavingKey] = useState(null);

  useEffect(() => {
    fetchPreferences();
  }, []);

  const fetchPreferences = async () => {
    try {
      setLoading(true);
      const res = await api.get('/notifications/preferences');
      setPreferences(res.preferences || []);
    } catch (err) {
      toast.error('Failed to load notification preferences: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (eventType, channel, currentValue) => {
    const nextValue = !currentValue;
    const key = `${channel}:${eventType}`;
    setSavingKey(key);

    // Optimistic UI update
    setPreferences((prev) =>
      prev.map((item) => {
        if (item.event_type === eventType) {
          return {
            ...item,
            channels: {
              ...item.channels,
              [channel]: nextValue,
            },
          };
        }
        return item;
      })
    );

    try {
      await api.put('/notifications/preferences', {
        updates: [{ channel, event_type: eventType, enabled: nextValue }],
      });
      toast.success('Preference updated');
    } catch (err) {
      // Revert on failure
      setPreferences((prev) =>
        prev.map((item) => {
          if (item.event_type === eventType) {
            return {
              ...item,
              channels: {
                ...item.channels,
                [channel]: currentValue,
              },
            };
          }
          return item;
        })
      );
      toast.error('Failed to save preference: ' + err.message);
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) return <PageLoading />;

  return (
    <Card style={{ maxWidth: 840, width: '100%' }}>
      <CardHead
        title="Notification & Channel Preferences"
        sub="Choose how and where you receive alerts for real estate activities and client interactions."
      />

      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', marginTop: 12, maxWidth: '100%' }}>
        <table style={{ width: '100%', minWidth: 460, borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--muted)', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              <th style={{ padding: '12px 16px', fontWeight: 600 }}>Activity / Event</th>
              <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600 }}>In-App (Bell)</th>
              <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600 }}>Email</th>
              <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600 }}>SMS</th>
            </tr>
          </thead>
          <tbody>
            {preferences.map((pref) => (
              <tr
                key={pref.event_type}
                style={{
                  borderBottom: '1px solid var(--border-light, #f1f5f9)',
                  transition: 'background 0.15s ease',
                }}
              >
                <td style={{ padding: '14px 16px' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: 14 }}>
                    {pref.label}
                  </div>
                  <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 2 }}>
                    Code: <code>{pref.event_type}</code>
                  </div>
                </td>

                {/* In-App Toggle */}
                <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(pref.channels?.in_app)}
                      disabled={savingKey === `in_app:${pref.event_type}`}
                      onChange={() => handleToggle(pref.event_type, 'in_app', pref.channels?.in_app)}
                      style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--primary)' }}
                    />
                  </label>
                </td>

                {/* Email Toggle */}
                <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(pref.channels?.email)}
                      disabled={savingKey === `email:${pref.event_type}`}
                      onChange={() => handleToggle(pref.event_type, 'email', pref.channels?.email)}
                      style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--primary)' }}
                    />
                  </label>
                </td>

                {/* SMS Toggle */}
                <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(pref.channels?.sms)}
                      disabled={savingKey === `sms:${pref.event_type}`}
                      onChange={() => handleToggle(pref.event_type, 'sms', pref.channels?.sms)}
                      style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--primary)' }}
                    />
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 24, padding: '14px 18px', background: 'var(--surface-subtle, #f8fafc)', borderRadius: 8, border: '1px solid var(--border)', display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <Icon name="mail" size={20} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: 13, color: 'var(--muted)', flex: 1, minWidth: 200 }}>
          Outbound transactional emails are delivered via <strong>Resend</strong>. Urgent appointment and lead assignment SMS alerts are dispatched to verified mobile numbers.
        </div>
      </div>
    </Card>
  );
}
