import { useCallback, useEffect, useRef, useState } from "react";

export function useFullscreen<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    function sync() {
      setIsFullscreen(Boolean(ref.current && document.fullscreenElement === ref.current));
    }
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (ref.current?.requestFullscreen) {
        await ref.current.requestFullscreen();
      }
    } catch {
      // 部分受限环境不支持 Fullscreen API 时静默忽略
    }
  }, []);

  return { ref, isFullscreen, toggleFullscreen };
}
