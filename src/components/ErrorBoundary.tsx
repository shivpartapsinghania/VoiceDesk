import { Component, type ReactNode, type ErrorInfo } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics in the browser console; never expose stack traces in the UI.
    console.error('VoiceDesk render error:', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ error: null });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <main className="min-h-screen bg-[#F8F8F6] flex items-center justify-center p-6">
          <section className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-7 shadow-sm">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600" aria-hidden="true">!</div>
            <h1 className="text-lg font-semibold text-slate-900">Something interrupted this workspace</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">VoiceDesk couldn’t render this screen. Your saved business records are not changed by this display error.</p>
            <button type="button" onClick={this.handleReset} className="mt-5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600">Reload workspace</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}
