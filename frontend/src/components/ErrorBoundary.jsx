import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error) {
    if (this.props.onError) {
      this.props.onError(error);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="fb-error-boundary" role="alert">
          <div className="fb-error-boundary-header">
            <AlertTriangle size={18} />
            <h3>Form Renderer Error</h3>
          </div>
          <p>{this.state.message}</p>
          <button type="button" className="fb-btn fb-btn-secondary" onClick={this.handleReset}>
            <RefreshCw size={14} />
            Retry Render
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
