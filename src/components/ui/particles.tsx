"use client";

import { type ComponentPropsWithoutRef, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { resolveMobileParticleConfig } from "./particles-config";

interface ParticlesProps extends ComponentPropsWithoutRef<"div"> {
  className?: string;
  quantity?: number;
  staticity?: number;
  ease?: number;
  size?: number;
  refresh?: boolean;
  color?: string;
  vx?: number;
  vy?: number;
}

function hexToRgb(hex: string): [number, number, number] {
  let value = hex.replace("#", "");
  if (value.length === 3) {
    value = value
      .split("")
      .map((char) => char + char)
      .join("");
  }
  const hexInt = Number.parseInt(value, 16);
  const red = (hexInt >> 16) & 255;
  const green = (hexInt >> 8) & 255;
  const blue = hexInt & 255;
  return [red, green, blue];
}

type Circle = {
  x: number;
  y: number;
  translateX: number;
  translateY: number;
  size: number;
  alpha: number;
  targetAlpha: number;
  dx: number;
  dy: number;
  magnetism: number;
};

export function Particles({
  className = "",
  quantity = 100,
  staticity = 50,
  ease = 50,
  size = 0.4,
  refresh: _refresh = false,
  color = "#ffffff",
  vx = 0,
  vy = 0,
  ...props
}: ParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const contextRef = useRef<CanvasRenderingContext2D | null>(null);
  const circlesRef = useRef<Circle[]>([]);
  const mouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const canvasSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const rafIDRef = useRef<number | null>(null);
  const resizeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameCountRef = useRef(0);
  const rgbRef = useRef<[number, number, number]>(hexToRgb(color));
  const runtimeRef = useRef(
    resolveMobileParticleConfig({
      viewportWidth: 1024,
      devicePixelRatio: 1,
      requestedQuantity: quantity,
      reducedMotion: false,
    }),
  );

  rgbRef.current = hexToRgb(color);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvasContainerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    contextRef.current = ctx;
    if (!ctx) return;

    const mqReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqFinePointer = window.matchMedia("(pointer: fine)");

    const createCircle = (): Circle => ({
      x: Math.floor(Math.random() * canvasSizeRef.current.w),
      y: Math.floor(Math.random() * canvasSizeRef.current.h),
      translateX: 0,
      translateY: 0,
      size: Math.floor(Math.random() * 2) + size,
      alpha: 0,
      targetAlpha: Number.parseFloat((Math.random() * 0.6 + 0.1).toFixed(1)),
      dx: (Math.random() - 0.5) * 0.1,
      dy: (Math.random() - 0.5) * 0.1,
      magnetism: 0.1 + Math.random() * 4,
    });

    const drawCircle = (circle: Circle, update = false) => {
      const { x, y, translateX, translateY, size: circleSize, alpha } = circle;
      const dpr = runtimeRef.current.dpr;
      const rgb = rgbRef.current;
      ctx.translate(translateX, translateY);
      ctx.beginPath();
      ctx.arc(x, y, circleSize, 0, 2 * Math.PI);
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
      ctx.fill();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!update) {
        circlesRef.current.push(circle);
      }
    };

    const syncRuntimeConfig = () => {
      runtimeRef.current = resolveMobileParticleConfig({
        viewportWidth: window.innerWidth,
        devicePixelRatio: window.devicePixelRatio || 1,
        requestedQuantity: quantity,
        reducedMotion: mqReduced.matches,
      });
    };

    const initCanvas = () => {
      syncRuntimeConfig();
      const { dpr, quantity: targetQuantity, enabled } = runtimeRef.current;

      canvasSizeRef.current.w = container.offsetWidth;
      canvasSizeRef.current.h = container.offsetHeight;
      canvas.width = canvasSizeRef.current.w * dpr;
      canvas.height = canvasSizeRef.current.h * dpr;
      canvas.style.width = `${canvasSizeRef.current.w}px`;
      canvas.style.height = `${canvasSizeRef.current.h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      circlesRef.current = [];
      if (!enabled) {
        ctx.clearRect(0, 0, canvasSizeRef.current.w, canvasSizeRef.current.h);
        return;
      }

      for (let i = 0; i < targetQuantity; i++) {
        drawCircle(createCircle());
      }
    };

    const stopLoop = () => {
      if (rafIDRef.current != null) {
        window.cancelAnimationFrame(rafIDRef.current);
        rafIDRef.current = null;
      }
    };

    const stepFrame = () => {
      const cfg = runtimeRef.current;
      if (!cfg.enabled || document.hidden) {
        rafIDRef.current = null;
        return;
      }

      frameCountRef.current = (frameCountRef.current + 1) % cfg.frameSkip;
      if (frameCountRef.current === 0) {
        const w = canvasSizeRef.current.w;
        const h = canvasSizeRef.current.h;
        ctx.clearRect(0, 0, w, h);

        const list = circlesRef.current;
        for (let i = 0; i < list.length; i++) {
          const circle = list[i];
          if (!circle) continue;

          const edge = [
            circle.x + circle.translateX - circle.size,
            w - circle.x - circle.translateX - circle.size,
            circle.y + circle.translateY - circle.size,
            h - circle.y - circle.translateY - circle.size,
          ];
          const closestEdge = Math.min(edge[0] ?? 0, edge[1] ?? 0, edge[2] ?? 0, edge[3] ?? 0);
          const edgeFade = Math.max(0, Math.min(1, closestEdge / 20));
          if (edgeFade >= 1) {
            circle.alpha = Math.min(circle.targetAlpha, circle.alpha + 0.02);
          } else {
            circle.alpha = circle.targetAlpha * edgeFade;
          }

          circle.x += circle.dx + vx;
          circle.y += circle.dy + vy;
          circle.translateX +=
            (mouseRef.current.x / (staticity / circle.magnetism) - circle.translateX) / ease;
          circle.translateY +=
            (mouseRef.current.y / (staticity / circle.magnetism) - circle.translateY) / ease;

          if (
            circle.x < -circle.size ||
            circle.x > w + circle.size ||
            circle.y < -circle.size ||
            circle.y > h + circle.size
          ) {
            const replacement = createCircle();
            list[i] = replacement;
            drawCircle(replacement, true);
          } else {
            drawCircle(circle, true);
          }
        }
      }

      rafIDRef.current = window.requestAnimationFrame(stepFrame);
    };

    const startLoop = () => {
      if (rafIDRef.current == null && runtimeRef.current.enabled && !document.hidden) {
        rafIDRef.current = window.requestAnimationFrame(stepFrame);
      }
    };

    const handleMouseMove = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const { w, h } = canvasSizeRef.current;
      const x = event.clientX - rect.left - w / 2;
      const y = event.clientY - rect.top - h / 2;
      if (x < w / 2 && x > -w / 2 && y < h / 2 && y > -h / 2) {
        mouseRef.current.x = x;
        mouseRef.current.y = y;
      }
    };

    const handleResize = () => {
      if (resizeTimeoutRef.current) clearTimeout(resizeTimeoutRef.current);
      resizeTimeoutRef.current = setTimeout(() => {
        initCanvas();
        if (runtimeRef.current.enabled) {
          startLoop();
        } else {
          stopLoop();
        }
      }, 200);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleReducedMotion = () => {
      initCanvas();
      if (runtimeRef.current.enabled) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    initCanvas();
    startLoop();

    if (mqFinePointer.matches) {
      window.addEventListener("mousemove", handleMouseMove, { passive: true });
    }
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibility);
    mqReduced.addEventListener("change", handleReducedMotion);

    return () => {
      stopLoop();
      if (resizeTimeoutRef.current) clearTimeout(resizeTimeoutRef.current);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      mqReduced.removeEventListener("change", handleReducedMotion);
    };
  }, [ease, quantity, size, staticity, vx, vy]);

  return (
    <div
      className={cn("pointer-events-none", className)}
      ref={canvasContainerRef}
      aria-hidden="true"
      {...props}
    >
      <canvas ref={canvasRef} className="size-full" />
    </div>
  );
}
