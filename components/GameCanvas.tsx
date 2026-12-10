"use client";
import { useEffect, useRef } from "react";

type Props = {
  houseCount: number;
  forFun?: boolean;
  onDelivered: (house: number) => Promise<string>;
  onFinished: () => void;
  onError: (msg: string) => void;
};

export default function GameCanvas(props: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    let game: { dispose(): void } | null = null;
    let cancelled = false;
    (async () => {
      const font = getComputedStyle(document.documentElement).getPropertyValue("--font-pixel").trim() || "monospace";
      try {
        await document.fonts.load(`16px ${font}`);
      } catch {}
      const { SleighGame } = await import("@/game/SleighGame");
      if (cancelled || !ref.current) return;
      game = new SleighGame(ref.current, {
        houseCount: cb.current.houseCount,
        forFun: cb.current.forFun,
        font,
        onDelivered: (house) => cb.current.onDelivered(house),
        onFinished: () => cb.current.onFinished(),
        onError: (m) => cb.current.onError(m),
      });
    })();
    return () => {
      cancelled = true;
      game?.dispose();
    };
  }, []);

  return <div ref={ref} className="game-shell" />;
}
