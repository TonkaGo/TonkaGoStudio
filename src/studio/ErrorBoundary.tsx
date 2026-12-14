// ErrorBoundary catches render errors so a broken view shows a
// recoverable fallback instead of a blank studio. The fallback is
// deliberately generic: no error text or component stack reaches the
// UI (details stay in the console for developers). Styling lives in
// components/error-boundary.scss (design tokens, no inline colors).
import { Component, ReactNode } from "react";

import { t } from "./i18n";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): Partial<State> {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error("ErrorBoundary caught an error:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary" role="alert">
          <h2>{t("error_boundary.title")}</h2>
          <p>{t("error_boundary.message")}</p>
          <button type="button" onClick={() => this.setState({ hasError: false })}>
            {t("error_boundary.retry")}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
