import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool } from 'lucide-react';

interface SignaturePadProps {
  disabled?: boolean;
  onSaveSignature: (file: File) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ disabled = false, onSaveSignature }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#1e1b4b';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasStrokes(false);
  };

  useEffect(() => {
    resetCanvas();
  }, []);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDrawing(true);
    setHasStrokes(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    setDrawing(false);
  };

  const handleVerifyAndAttach = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes || disabled) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], 'borrower_signature.png', { type: 'image/png' });
      onSaveSignature(file);
    }, 'image/png');
  };

  return (
    <div className="space-y-2 pt-2 border-t border-violet-200/70">
      <div className="flex items-center justify-between text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1 font-medium text-violet-800">
          <PenTool className="w-3 h-3" />
          Sign inside the box
        </span>
        <button
          type="button"
          onClick={resetCanvas}
          disabled={disabled}
          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 disabled:opacity-50 cursor-pointer"
        >
          <Eraser className="w-3 h-3" />
          Clear
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={480}
        height={160}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-24 bg-white border border-dashed border-violet-300 rounded-lg touch-none cursor-crosshair"
      />

      <button
        type="button"
        disabled={disabled || !hasStrokes}
        onClick={handleVerifyAndAttach}
        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-50 rounded-lg cursor-pointer"
      >
        <Check className="w-3.5 h-3.5" />
        Verify &amp; Attach Drawn Signature
      </button>
    </div>
  );
};
