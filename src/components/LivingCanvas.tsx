'use client';

import { useEffect, useRef } from 'react';
import { init, destroy } from '@/creatures/bug';

export default function LivingCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    init(canvasRef.current);
    return () => {
      destroy();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full -z-10 pointer-events-none"
    />
  );
}
