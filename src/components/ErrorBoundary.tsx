import { Component, type ReactNode } from "react";

/** Keeps one broken page from blanking the whole site. Resets when the route changes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { err: Error | null; key: string }> {
  state = { err: null as Error | null, key: this.props.resetKey };
  static getDerivedStateFromError(err: Error) { return { err }; }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { err: Error | null; key: string }) {
    return p.resetKey !== s.key ? { err: null, key: p.resetKey } : null;
  }
  componentDidCatch(err: Error) { console.error(err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="text-3xl">⚠️</div>
        <h1 className="mt-2 text-lg text-ink">This page hit a problem</h1>
        <p className="mt-1 text-sm text-ink-3">The rest of runthestats still works. Go back or pick another page.</p>
        <button onClick={() => history.back()} className="mt-4 h-10 rounded-lg border border-line bg-card px-4 text-sm text-ink hover:border-line-2">Go back</button>
      </div>
    );
  }
}
