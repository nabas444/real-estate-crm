import React from 'react';
import { Card, Button } from './ui.jsx';
import Icon from './Icon.jsx';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo);
  }

  handleReset = () => {
    if (this.props.onReset) {
      try {
        this.props.onReset();
      } catch (e) {
        console.error('Error in ErrorBoundary onReset:', e);
      }
    }
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return typeof this.props.fallback === 'function'
          ? this.props.fallback({ error: this.state.error, reset: this.handleReset })
          : this.props.fallback;
      }

      const sectionTitle = this.props.title || 'This section encountered an issue';
      const isCompact = this.props.compact || this.props.inline;

      if (isCompact) {
        return (
          <div
            style={{
              padding: '16px 20px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fecaca',
              margin: '12px 0',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: '#fee2e2',
                color: '#dc2626',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                marginTop: 2,
              }}
            >
              <Icon name="alertTriangle" size={18} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#991b1b', marginBottom: 4 }}>
                {sectionTitle}
              </div>
              <div style={{ fontSize: 13, color: '#7f1d1d', marginBottom: 10, wordBreak: 'break-word' }}>
                {this.state.error?.message || 'A localized rendering error occurred in this component.'}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline sm"
                  onClick={this.handleReset}
                  style={{ fontSize: 12, padding: '4px 10px', background: '#fff', borderColor: '#fca5a5', color: '#991b1b' }}
                >
                  ↻ Reset Component
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div style={{ padding: 32, display: 'flex', justifyContent: 'center', width: '100%' }}>
          <Card style={{ maxWidth: 600, width: '100%', textAlign: 'center', padding: '40px 24px' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: '#fee2e2',
                color: '#dc2626',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Icon name="alertTriangle" size={28} />
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>
              {sectionTitle}
            </h2>
            <p style={{ color: '#64748b', fontSize: 14, marginBottom: 20, wordBreak: 'break-word' }}>
              {this.state.error?.message || 'An unexpected error occurred while rendering this section.'}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <Button variant="ghost" onClick={this.handleReset}>
                Try Again
              </Button>
              <Button variant="primary" onClick={() => window.location.reload()}>
                Reload Page
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
