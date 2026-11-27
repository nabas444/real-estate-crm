import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { portalApi } from '../api.js';
import { money } from '../format.js';
import Icon from '../components/Icon.jsx';
import { useToast } from '../components/Toast.jsx';

export default function ClientPortal() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [client, setClient] = useState(null);

  // Login state
  const [emailInput, setEmailInput] = useState('');
  const [linkSent, setLinkSent] = useState(false);

  // Active portal tab
  const [activeTab, setActiveTab] = useState('pipeline'); // pipeline, favorites, messages, alerts, review

  // Data states
  const [pipeline, setPipeline] = useState({ inquiries: [], appointments: [], deals: [] });
  const [favorites, setFavorites] = useState([]);
  const [messages, setMessages] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [hp, setHp] = useState('');

  // Auto-verify token from URL parameter or restore session from httpOnly cookie (NEW-02)
  useEffect(() => {
    const urlToken = searchParams.get('token');
    if (urlToken) {
      setVerifying(true);
      portalApi.post('/auth/verify', { token: urlToken })
        .then((res) => {
          setClient(res.client);
          toast.success('Successfully authenticated! Welcome to your client portal.');
          // Remove token param from URL cleanly
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch((err) => {
          toast.error(err.message || 'Magic link is invalid or has expired.');
        })
        .finally(() => {
          setVerifying(false);
          setLoading(false);
        });
    } else {
      // Check existing cookie session
      portalApi.get('/me')
        .then((data) => {
          setClient(data);
        })
        .catch(() => {
          setClient(null);
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, [searchParams]);

  // Load specific tab data when client is authenticated
  useEffect(() => {
    if (client) {
      loadTabData(activeTab);
    }
  }, [client, activeTab]);

  const loadTabData = (tab) => {
    if (tab === 'pipeline') {
      portalApi.get('/pipeline').then(setPipeline).catch(console.error);
    } else if (tab === 'favorites') {
      portalApi.get('/favorites').then(setFavorites).catch(console.error);
    } else if (tab === 'messages') {
      portalApi.get('/messages').then(setMessages).catch(console.error);
    } else if (tab === 'alerts') {
      portalApi.get('/alerts').then(setAlerts).catch(console.error);
    }
  };

  const handleMagicLinkSubmit = async (e) => {
    e.preventDefault();
    if (!emailInput || !emailInput.includes('@')) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await portalApi.post('/auth/magic-link', { email: emailInput, _hp: hp });
      setLinkSent(true);
      toast.success(res.message || 'Magic link dispatched to your inbox!');
      // In local dev/test mode, auto-fill for developer convenience
      if (res.testToken) {
        console.log('Dev Magic Link Token:', res.testToken);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to dispatch magic link.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await portalApi.post('/auth/logout');
    } catch (_) {}
    setClient(null);
    toast.info('Signed out from client portal.');
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    setSendingMessage(true);
    try {
      const res = await portalApi.post('/messages', { message: newMessage });
      setMessages((prev) => [...prev, res]);
      setNewMessage('');
      toast.success('Message sent to your assigned agent!');
    } catch (err) {
      toast.error(err.message || 'Failed to send message.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleRemoveFavorite = async (item) => {
    try {
      const isCar = item?.module === 'vehicle' || Boolean(item?.vehicle_id);
      const targetId = isCar ? item.vehicle_id : (item.property_id || item.id);
      if (isCar) {
        await portalApi.del(`/favorites/vehicle/${targetId}`);
      } else {
        await portalApi.del(`/favorites/${targetId}`);
      }
      setFavorites((prev) => prev.filter((p) => p.id !== item.id));
      toast.success(isCar ? 'Removed from saved vehicles.' : 'Removed from saved homes.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteAlert = async (alertId) => {
    try {
      await portalApi.del(`/alerts/${alertId}`);
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      toast.success('Alert unsubscribed.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!reviewComment || reviewComment.length < 10) {
      toast.error('Review comment must be at least 10 characters.');
      return;
    }

    setSubmittingReview(true);
    try {
      await portalApi.post('/reviews', {
        rating: reviewRating,
        comment: reviewComment
      });
      toast.success('Thank you! Your verified review has been published.');
      setReviewComment('');
      setActiveTab('pipeline');
    } catch (err) {
      toast.error(err.message || 'Failed to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  // ── 1. UN-AUTHENTICATED: MAGIC LINK LOGIN ──────────────────────────────────
  if (!client) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg, #f8fafc)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ maxWidth: 460, width: '100%', background: '#ffffff', borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.06)', padding: 36 }}>
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div style={{ width: 54, height: 54, borderRadius: '50%', background: '#e0f2fe', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Icon name="key" size={24} />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 700, color: '#0f172a' }}>
              Client Portal Login
            </h2>
            <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>
              Passwordless access to your inquiries, saved homes, and agent messages.
            </p>
          </div>

          {verifying ? (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ fontSize: 15, color: '#0284c7', fontWeight: 600 }}>Verifying your secure magic link...</div>
            </div>
          ) : linkSent ? (
            <div style={{ textAlign: 'center', padding: '16px 0' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                <Icon name="check" size={24} />
              </div>
              <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 600, color: '#166534' }}>
                Check Your Inbox!
              </h3>
              <p style={{ color: '#475569', fontSize: 14, lineHeight: 1.5, marginBottom: 20 }}>
                We sent a secure magic link to <strong>{emailInput}</strong>. Click the link in your email to sign in instantly.
              </p>
              <button
                type="button"
                className="btn btn-outline"
                style={{ width: '100%' }}
                onClick={() => setLinkSent(false)}
              >
                Send Another Link
              </button>
            </div>
          ) : (
            <form onSubmit={handleMagicLinkSubmit}>
              {/* Invisible honeypot field for bot suppression */}
              <input
                type="text"
                name="_hp"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                style={{ display: 'none' }}
                tabIndex="-1"
                autoComplete="off"
              />

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', marginBottom: 8, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                  Email Address
                </label>
                <input
                  type="email"
                  className="input"
                  placeholder="name@example.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  style={{ width: '100%', padding: '12px 14px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ width: '100%', padding: '12px', fontSize: 15, fontWeight: 600 }}
              >
                {loading ? 'Sending link...' : 'Send Magic Sign-In Link'}
              </button>

              <div style={{ marginTop: 24, textAlign: 'center' }}>
                <a href="/" style={{ color: '#64748b', fontSize: 13, textDecoration: 'none' }}>
                  ← Return to Public Portal
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ── 2. AUTHENTICATED: CLIENT PORTAL SHELL ──────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg, #f8fafc)' }}>
      {/* Top Header */}
      <header style={{ background: '#ffffff', borderBottom: '1px solid #e2e8f0', padding: '16px 24px' }}>
        <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: 8, background: '#e0f2fe', color: '#0284c7' }}>
              <Icon name="home" size={20} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 17, color: '#0f172a' }}>
                {client?.organization_name || 'Client Engagement Portal'}
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                Welcome back, {client?.name || client?.email}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <a href="/" style={{ fontSize: 13, color: '#0284c7', textDecoration: 'none', fontWeight: 600 }}>
              Browse Listings
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="btn btn-outline"
              style={{ padding: '6px 14px', fontSize: 12 }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main style={{ maxWidth: 1100, margin: '24px auto', padding: '0 16px' }}>
        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #e2e8f0', marginBottom: 24, overflowX: 'auto', paddingBottom: 2 }}>
          {[
            { id: 'pipeline', label: 'Inquiries & Deals', iconName: 'layers' },
            { id: 'favorites', label: `Saved Homes (${favorites.length})`, iconName: 'heart' },
            { id: 'messages', label: `Messages (${messages.length})`, iconName: 'message' },
            { id: 'alerts', label: `Property Alerts (${alerts.length})`, iconName: 'bell' },
            { id: 'review', label: 'Leave Review', iconName: 'star' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '10px 18px',
                background: activeTab === tab.id ? '#0284c7' : 'transparent',
                color: activeTab === tab.id ? '#ffffff' : '#64748b',
                border: 'none',
                borderRadius: '6px 6px 0 0',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                whiteSpace: 'nowrap'
              }}
            >
              <Icon name={tab.iconName} size={15} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: INQUIRIES & DEALS PIPELINE */}
        {activeTab === 'pipeline' && (
          <div>
            {/* Assigned Agent Card */}
            {client?.agent_name && (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 20, marginBottom: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#0284c7', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18 }}>
                    {client.agent_name[0]}
                  </div>
                  <div>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: '#0284c7', fontWeight: 700 }}>
                      Your Dedicated Agent
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                      {client.agent_name}
                    </div>
                    <div style={{ fontSize: 13, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {client.agent_phone && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Icon name="phone" size={13} /> {client.agent_phone} •
                        </span>
                      )}
                      <span>{client.agent_email}</span>
                    </div>
                  </div>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={() => setActiveTab('messages')}
                  style={{ padding: '8px 18px', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="message" size={14} /> Send Agent Message
                </button>
              </div>
            )}

            {/* Active Deals Section */}
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>
              Active Deals & Offers
            </h3>
            {pipeline.deals.length === 0 ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 32, textAlign: 'center', color: '#64748b', marginBottom: 28 }}>
                No deals currently under contract. When you make an offer on a property, your transaction progress will appear here.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 16, marginBottom: 28 }}>
                {pipeline.deals.map((deal) => (
                  <div key={deal.id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                      <strong style={{ fontSize: 15, color: '#0f172a' }}>{deal.title}</strong>
                      <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 12, fontWeight: 700, textTransform: 'uppercase', background: '#e0f2fe', color: '#0369a1' }}>
                        {deal.stage.replace('_', ' ')}
                      </span>
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: '#0284c7', marginBottom: 8 }}>
                      {deal.currency || 'ETB'} {Number(deal.value).toLocaleString()}
                    </div>
                    {deal.vehicle_title ? (
                      <div style={{ fontSize: 13, color: '#c2410c', fontWeight: 600, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Icon name="car" size={14} /> Vehicle: {deal.vehicle_year || ''} {deal.vehicle_title}
                      </div>
                    ) : deal.property_title ? (
                      <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Icon name="home" size={14} /> Property: {deal.property_title}
                      </div>
                    ) : null}
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      Created on {new Date(deal.created_at).toLocaleDateString()}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Inquiries & Tour Requests */}
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>
              Recent Inquiries & Viewing Requests
            </h3>
            {pipeline.inquiries.length === 0 ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 32, textAlign: 'center', color: '#64748b' }}>
                No active inquiries recorded.
              </div>
            ) : (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <tr>
                      <th style={{ padding: '12px 16px', fontSize: 12, fontWeight: 600, color: '#64748b' }}>Item</th>
                      <th style={{ padding: '12px 16px', fontSize: 12, fontWeight: 600, color: '#64748b' }}>Status</th>
                      <th style={{ padding: '12px 16px', fontSize: 12, fontWeight: 600, color: '#64748b' }}>Date</th>
                      <th style={{ padding: '12px 16px', fontSize: 12, fontWeight: 600, color: '#64748b' }}>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pipeline.inquiries.map((inq) => (
                      <tr key={inq.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '12px 16px', fontSize: 14, fontWeight: 600, color: '#0f172a' }}>
                          {inq.vehicle_title ? (
                            <span style={{ color: '#c2410c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Icon name="car" size={14} /> {inq.vehicle_year || ''} {inq.vehicle_title}
                            </span>
                          ) : (
                            inq.property_title ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                <Icon name="home" size={14} /> {inq.property_title}
                              </span>
                            ) : 'General Agency Inquiry'
                          )}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 10, background: '#f1f5f9', color: '#475569', fontWeight: 600, textTransform: 'capitalize' }}>
                            {inq.status}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 13, color: '#64748b' }}>
                          {new Date(inq.created_at).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 13, color: '#64748b', maxWidth: 280, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {inq.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SAVED FAVORITES */}
        {activeTab === 'favorites' && (
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>
              Your Saved &amp; Shortlisted Homes &amp; Vehicles
            </h3>
            {favorites.length === 0 ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 48, textAlign: 'center', color: '#64748b' }}>
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#fee2e2', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <Icon name="heart" size={28} />
                </div>
                <div style={{ fontSize: 16, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>No saved items yet</div>
                <p style={{ margin: '0 0 16px', fontSize: 14 }}>
                  Browse our properties or vehicles and bookmark your favorites to track them here.
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                  <a href="/" className="btn btn-primary" style={{ display: 'inline-block' }}>
                    Explore Properties
                  </a>
                  <a href="/cars" className="btn btn-primary" style={{ display: 'inline-block', background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)' }}>
                    Explore Cars
                  </a>
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 20 }}>
                {favorites.map((item) => {
                  const isCar = item.module === 'vehicle' || Boolean(item.vehicle_id);
                  const title = isCar ? (item.vehicle_title || `${item.vehicle_year || ''} ${item.vehicle_make_name || ''} ${item.vehicle_model_name || ''}`.trim()) : item.title;
                  const price = isCar ? item.vehicle_price : item.price;
                  const cover = isCar ? item.vehicle_cover : item.property_cover || item.cover;
                  const link = isCar ? `/cars/${item.vehicle_slug || item.vehicle_id}` : `/properties/${item.property_id || item.id}`;
                  return (
                    <div key={item.id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ height: 180, background: '#e2e8f0', position: 'relative' }}>
                        {cover ? (
                          <img src={cover} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', gap: 6 }}>
                            <Icon name={isCar ? 'car' : 'home'} size={16} />
                            <span>{isCar ? 'Vehicle' : 'Property'}</span>
                          </div>
                        )}
                        <span style={{ position: 'absolute', top: 12, left: 12, background: isCar ? '#ea580c' : 'rgba(0,0,0,0.65)', color: '#ffffff', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {isCar && <Icon name="car" size={12} />}
                          <span>{isCar ? 'Vehicle' : (item.listing_type || 'Property')}</span>
                        </span>
                      </div>

                      <div style={{ padding: 16, flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ fontSize: 18, fontWeight: 700, color: isCar ? '#ea580c' : '#0284c7', marginBottom: 4 }}>
                          {item.property_currency || 'ETB'} {Number(price || 0).toLocaleString()}
                        </div>
                        <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 600, color: '#0f172a' }}>
                          {title}
                        </h4>
                        <div style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
                          {isCar ? (
                            `Mileage: ${item.vehicle_mileage ? `${Number(item.vehicle_mileage).toLocaleString()} km` : '—'} • ${item.vehicle_transmission || 'Auto'}`
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Icon name="pin" size={13} style={{ color: 'var(--purple)' }} />
                              <span>{item.property_location || 'Prime Location'}</span>
                            </span>
                          )}
                        </div>

                        <div style={{ marginTop: 'auto', display: 'flex', gap: 10 }}>
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-primary"
                            style={{ flex: 1, textAlign: 'center', fontSize: 13, padding: '8px', background: isCar ? 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)' : undefined }}
                          >
                            View Details
                          </a>
                          <button
                            type="button"
                            onClick={() => handleRemoveFavorite(item)}
                            className="btn btn-outline"
                            style={{ padding: '8px 12px', fontSize: 13, color: '#ef4444', borderColor: '#fecaca', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            title="Remove from saved"
                          >
                            <Icon name="x" size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AGENT MESSAGING */}
        {activeTab === 'messages' && (
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, display: 'flex', flexDirection: 'column', height: '600px' }}>
            <div style={{ padding: '14px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 600, fontSize: 15, color: '#0f172a' }}>
                Conversation with {client?.agent_name || 'Your Assigned Agent'}
              </div>
              <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 600 }}>● Direct Message Stream</span>
            </div>

            {/* Messages Scroll Area */}
            <div style={{ flex: 1, padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {messages.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', margin: 'auto' }}>
                  <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f1f5f9', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                    <Icon name="message" size={26} />
                  </div>
                  <div>No messages yet. Send a message below to reach your agent directly.</div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isClient = msg.sender_type === 'client';
                  return (
                    <div
                      key={msg.id}
                      style={{
                        alignSelf: isClient ? 'flex-end' : 'flex-start',
                        maxWidth: '75%',
                        background: isClient ? '#0284c7' : '#f1f5f9',
                        color: isClient ? '#ffffff' : '#0f172a',
                        borderRadius: 12,
                        padding: '10px 16px',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, opacity: 0.8 }}>
                        {isClient ? 'You' : msg.sender_name || 'Agent'}
                      </div>
                      <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                        {msg.message}
                      </div>
                      <div style={{ fontSize: 10, marginTop: 4, textAlign: 'right', opacity: 0.7 }}>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Message Input Box */}
            <form onSubmit={handleSendMessage} style={{ padding: 14, borderTop: '1px solid #e2e8f0', display: 'flex', gap: 10 }}>
              <input
                type="text"
                className="input"
                placeholder="Type your message to your agent..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                style={{ flex: 1, padding: '10px 14px', borderRadius: 6, border: '1px solid #cbd5e1' }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sendingMessage || !newMessage.trim()}
                style={{ padding: '10px 20px', fontWeight: 600 }}
              >
                {sendingMessage ? 'Sending...' : 'Send'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: PROPERTY ALERTS */}
        {activeTab === 'alerts' && (
          <div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', marginBottom: 14 }}>
              Active Property Alerts & Subscriptions
            </h3>
            {alerts.length === 0 ? (
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 36, textAlign: 'center', color: '#64748b' }}>
                <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#f1f5f9', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
                  <Icon name="bell" size={26} />
                </div>
                <div style={{ fontSize: 16, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
                  No saved search alerts active
                </div>
                <p style={{ margin: '0 0 16px', fontSize: 14 }}>
                  Subscribe to property alerts so you are notified via email as soon as matching properties hit the market.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
                {alerts.map((alert) => (
                  <div key={alert.id} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                      <strong style={{ fontSize: 16, color: '#0f172a' }}>{alert.name}</strong>
                      <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 10, background: '#dcfce7', color: '#16a34a', fontWeight: 600 }}>
                        {alert.notify_frequency}
                      </span>
                    </div>

                    <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
                      {alert.criteria ? Object.entries(alert.criteria).map(([k, v]) => `${k}: ${v}`).join(', ') : 'All Properties'}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>
                        Created: {new Date(alert.created_at).toLocaleDateString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteAlert(alert.id)}
                        className="btn btn-outline"
                        style={{ padding: '4px 10px', fontSize: 12, color: '#ef4444' }}
                      >
                        Unsubscribe
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: LEAVE A VERIFIED REVIEW */}
        {activeTab === 'review' && (
          <div style={{ maxWidth: 640, margin: '0 auto', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 28 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700, color: '#0f172a' }}>
              Leave a Verified Client Review
            </h3>
            <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: 14 }}>
              As a verified client, your feedback is displayed with a verified badge across public agency profiles.
            </p>

            <form onSubmit={handleReviewSubmit}>
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 8 }}>
                  Overall Rating
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 2,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      <Icon
                        name="star"
                        size={24}
                        style={{
                          fill: star <= reviewRating ? '#eab308' : 'transparent',
                          color: star <= reviewRating ? '#eab308' : '#cbd5e1',
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 8 }}>
                  Your Comments & Experience
                </label>
                <textarea
                  className="input"
                  rows={4}
                  placeholder="Describe your experience with the agency and your agent..."
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 14 }}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingReview}
                style={{ width: '100%', padding: '12px', fontSize: 15, fontWeight: 600 }}
              >
                {submittingReview ? 'Submitting...' : 'Post Verified Review'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
