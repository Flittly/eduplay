import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode
} from "react";
import Modal from "./Modal";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

interface FeedbackContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null
  );
  const nextIdRef = useRef(1);

  const showToast = useCallback((message: string, kind: ToastKind = "info") => {
    const id = nextIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  const confirm = useCallback((input: ConfirmOptions | string) => {
    const options: ConfirmOptions =
      typeof input === "string" ? { message: input } : input;
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ ...options, resolve });
    });
  }, []);

  function resolveConfirm(result: boolean) {
    if (!pendingConfirm) return;
    const { resolve } = pendingConfirm;
    setPendingConfirm(null);
    resolve(result);
  }

  return (
    <FeedbackContext.Provider value={{ showToast, confirm }}>
      {children}

      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className={`toast-item toast-${item.kind}`}>
              <span>{item.message}</span>
              <button
                type="button"
                className="toast-close"
                aria-label="关闭提示"
                onClick={() =>
                  setToasts((prev) => prev.filter((t) => t.id !== item.id))
                }
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {pendingConfirm && (
        <Modal
          onClose={() => resolveConfirm(false)}
          className="confirm-modal"
          ariaLabel={pendingConfirm.title ?? "操作确认"}
        >
          <h2>{pendingConfirm.title ?? "请确认操作"}</h2>
          <p className="confirm-message">{pendingConfirm.message}</p>
          <div className="modal-actions">
            <button
              type="button"
              className={pendingConfirm.danger ? "danger" : "primary"}
              onClick={() => resolveConfirm(true)}
              autoFocus
            >
              {pendingConfirm.confirmText ?? "确定"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => resolveConfirm(false)}
            >
              {pendingConfirm.cancelText ?? "取消"}
            </button>
          </div>
        </Modal>
      )}
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error("useFeedback must be used within FeedbackProvider");
  }
  return ctx;
}
