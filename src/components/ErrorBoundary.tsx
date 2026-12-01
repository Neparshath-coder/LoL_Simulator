import { Component, type ReactNode } from 'react';

interface State { error: Error | null }

/** Safety net: a render error shows a message instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="status error" role="alert">
          <p>Something went wrong: {this.state.error.message}</p>
          <button onClick={() => { window.location.hash = '#/champions'; this.setState({ error: null }); }}>Back to start</button>
        </div>
      );
    }
    return this.props.children;
  }
}
