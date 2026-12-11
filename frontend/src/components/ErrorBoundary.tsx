import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ error: null });
    window.location.assign("/");
  };

  render() {
    if (this.state.error) {
      return (
        <div className="page-content" style={{ maxWidth: 640, margin: "64px auto" }}>
          <section className="panel" style={{ padding: 28 }}>
            <p className="page-kicker">页面异常</p>
            <h1 style={{ marginTop: 4 }}>页面渲染遇到了一点问题</h1>
            <p className="error" style={{ marginTop: 12 }}>
              {this.state.error.message || "未知前端异常"}
            </p>
            <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
              <button className="primary" type="button" onClick={this.handleReload}>
                刷新页面
              </button>
              <button className="secondary" type="button" onClick={this.handleGoHome}>
                返回首页
              </button>
            </div>
          </section>
        </div>
      );
    }
    return this.props.children;
  }
}
