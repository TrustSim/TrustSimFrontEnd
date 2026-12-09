"use client";

import { useEffect, useRef, useState } from "react";

const LOCK_COUNT_KEY = "trustsimModalLockCount";
const PREV_OVERFLOW_KEY = "trustsimModalPrevOverflow";

interface UseModalDialogOptions {
  open: boolean;
  active?: boolean;
  onClose: () => void;
}

/**
 * Chuẩn hóa lifecycle cho modal dùng React Portal:
 * - Khóa cuộn body theo ref-count (hỗ trợ modal lồng nhau an toàn)
 * - Bắt phím Escape khi modal đang ở lớp trên cùng (`active !== false`)
 * - Khôi phục focus về phần tử mở modal sau khi đóng
 */
export function useModalDialog({ open, active = true, onClose }: UseModalDialogOptions) {
  const [mounted, setMounted] = useState(false);
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Body scroll lock (ref-counted) + focus save/restore
  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const body = document.body;
    const currentCount = Number.parseInt(body.dataset[LOCK_COUNT_KEY] || "0", 10) || 0;
    if (currentCount === 0) {
      body.dataset[PREV_OVERFLOW_KEY] = body.style.overflow;
      body.style.overflow = "hidden";
    }
    body.dataset[LOCK_COUNT_KEY] = String(currentCount + 1);

    const focusTimer = window.requestAnimationFrame(() => {
      dialogRef.current?.focus({ preventScroll: true });
    });

    return () => {
      window.cancelAnimationFrame(focusTimer);
      const count = Number.parseInt(body.dataset[LOCK_COUNT_KEY] || "1", 10) || 1;
      const nextCount = Math.max(0, count - 1);
      if (nextCount === 0) {
        body.style.overflow = body.dataset[PREV_OVERFLOW_KEY] ?? "";
        delete body.dataset[LOCK_COUNT_KEY];
        delete body.dataset[PREV_OVERFLOW_KEY];
      } else {
        body.dataset[LOCK_COUNT_KEY] = String(nextCount);
      }

      const prevEl = previousFocusRef.current;
      if (prevEl && prevEl.isConnected) {
        prevEl.focus({ preventScroll: true });
      }
      previousFocusRef.current = null;
    };
  }, [open]);

  // Escape key handler (only for top-most active modal)
  useEffect(() => {
    if (!open || !active || typeof window === "undefined") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, active]);

  return { mounted, dialogRef };
}
