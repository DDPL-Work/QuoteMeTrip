import React from 'react';
import { ErrorState } from '@troublefree/ui';

const RELOAD_FLAG_KEY = 'qmt_chunk_reload_attempted';
const RELOAD_COOLDOWN_MS = 15000;

function isChunkLoadError(error) {
  const name = String(error?.name || '');
  const message = String(error?.message || '');
  return (
    name === 'ChunkLoadError' ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message)
  );
}

/**
 * Error boundary dedicated to React.lazy() routes and homepage sections.
 * Performs at most one automatic reload per RELOAD_COOLDOWN_MS window on stale
 * chunk errors to prevent infinite reload loops, and always offers a manual
 * reload button.
 */
export class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error) && typeof window !== 'undefined') {
      try {
        const lastAttempt = Number(window.sessionStorage.getItem(RELOAD_FLAG_KEY) || 0);
        const now = Date.now();
        if (!Number.isFinite(lastAttempt) || now - lastAttempt > RELOAD_COOLDOWN_MS) {
          window.sessionStorage.setItem(RELOAD_FLAG_KEY, String(now));
          window.location.reload();
        }
      } catch {
        // Ignore storage errors (private browsing)
      }
    }
  }

  handleReload = () => {
    try {
      window.sessionStorage.removeItem(RELOAD_FLAG_KEY);
    } catch {
      // Ignore storage errors
    }
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const { compact = false } = this.props;
      const chunkError = isChunkLoadError(this.state.error);
      const title = chunkError ? 'New Version Available' : 'Unable to Load Section';
      const message = chunkError
        ? 'A newer version of QuoteMeTrip is available. Please reload the page to continue.'
        : 'Something went wrong while loading this content. Please reload and try again.';

      return (
        <div
          style={{
            padding: compact ? '24px 16px' : '48px 20px',
            maxWidth: '600px',
            margin: '0 auto',
          }}
          role="alert"
        >
          <ErrorState title={title} message={message} onRetry={this.handleReload} />
        </div>
      );
    }

    return this.props.children;
  }
}

export default ChunkErrorBoundary;
