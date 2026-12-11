import { useEffect, type ReactNode } from "react";
import { useModalPresence } from "../modalStore";

interface ModalProps {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  preventClose?: boolean;
  ariaLabel?: string;
}

export default function Modal({
  onClose,
  children,
  className = "",
  preventClose = false,
  ariaLabel
}: ModalProps) {
  useModalPresence(true);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !preventClose) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, preventClose]);

  return (
    <div
      className="modal-mask"
      onClick={() => {
        if (!preventClose) {
          onClose();
        }
      }}
    >
      <div
        className={`modal-card ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
