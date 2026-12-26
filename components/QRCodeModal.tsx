"use client";

import { useCallback, useState } from "react";
import QRCode from "qrcode";
import { useBaseUrl } from "@/components/BaseUrlProvider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface QRCodeModalProps {
  sessionCode: string;
  onClose: () => void;
}

export default function QRCodeModal({ sessionCode, onClose }: QRCodeModalProps) {
  // There is no DialogTrigger to give focus back to, so remember who opened it
  const [opener] = useState(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)
  );
  const [copied, setCopied] = useState(false);

  // The configured public URL if any, otherwise the address in use
  const configuredUrl = useBaseUrl();
  const baseUrl = configuredUrl || (typeof window !== "undefined" ? window.location.origin : "");
  const joinUrl = `${baseUrl}/pick/join?code=${sessionCode}`;

  // A callback ref: the dialog mounts its content after this component
  const drawQr = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      QRCode.toCanvas(canvas, joinUrl, {
        width: 256,
        margin: 2,
        color: {
          dark: "#000000",
          light: "#ffffff",
        },
      });
    },
    [joinUrl]
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(sessionCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement("textarea");
      textArea.value = sessionCode;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto bg-card rounded-3xl p-8 sm:max-w-sm"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          opener?.focus();
        }}
      >
        <DialogHeader className="text-center sm:text-center">
          <DialogTitle className="text-2xl font-black">Invite Players</DialogTitle>
          <DialogDescription>Scan the QR code or share the session code</DialogDescription>
        </DialogHeader>

        {/* QR Code */}
        <div className="bg-white rounded-2xl p-4 flex items-center justify-center">
          <canvas ref={drawQr} role="img" aria-label="QR code with the join link" className="max-w-full" />
        </div>

        {/* Session Code */}
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wider mb-2 text-center">
            Session Code
          </p>
          <button
            onClick={handleCopyCode}
            className="w-full bg-muted hover:bg-accent border border-input rounded-xl py-4 px-6 text-center transition-all"
          >
            <span className="text-3xl font-black tracking-[0.3em] text-primary">
              {sessionCode}
            </span>
            <span className="block text-muted-foreground text-xs mt-1" role="status">
              {copied ? "Copied!" : "Tap to copy"}
            </span>
          </button>
        </div>

        {/* Copy Link Button */}
        <button
          onClick={handleCopyLink}
          className="w-full bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,var(--primary),var(--foreground)_10%)] py-3 rounded-xl font-medium transition-colors"
        >
          Copy Join Link
        </button>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="w-full bg-secondary hover:bg-accent text-secondary-foreground py-3 rounded-xl font-medium transition-colors"
        >
          Close
        </button>
      </DialogContent>
    </Dialog>
  );
}
