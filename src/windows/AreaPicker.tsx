import React, { useEffect, useRef, useState } from 'react';

// Full-screen picker for a part of the screen: the meeting's chat, so that Eagle notices new
// messages there, or a screenshot. Esc cancels.

type Point = { x: number; y: number };

const forChat = new URLSearchParams(window.location.search).get('for') !== 'screenshot';
const SMALLEST = forChat ? 40 : 10;

const AreaPicker: React.FC = () => {
    const [start, setStart] = useState<Point | null>(null);
    const [end, setEnd] = useState<Point | null>(null);
    const done = useRef(false);

    useEffect(() => {
        document.documentElement.style.background = 'transparent';
        document.body.style.background = 'transparent';
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !done.current) {
                done.current = true;
                window.electronAPI.chatAreaPicked(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const rect = start && end ? {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
    } : null;

    const finish = () => {
        if (done.current) return;
        if (rect && rect.width >= SMALLEST && rect.height >= SMALLEST) {
            done.current = true;
            window.electronAPI.chatAreaPicked(rect);
        } else {
            setStart(null);
            setEnd(null);
        }
    };

    return (
        <div
            className="fixed inset-0 select-none"
            style={{ cursor: 'crosshair', background: rect ? 'transparent' : 'rgba(0,0,0,0.35)' }}
            onMouseDown={e => { setStart({ x: e.clientX, y: e.clientY }); setEnd({ x: e.clientX, y: e.clientY }); }}
            onMouseMove={e => { if (start) setEnd({ x: e.clientX, y: e.clientY }); }}
            onMouseUp={finish}
        >
            {rect && (
                <div
                    className="absolute pointer-events-none"
                    style={{
                        left: rect.x, top: rect.y, width: rect.width, height: rect.height,
                        border: '2px solid #F5A524',
                        borderRadius: 6,
                        boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)',
                    }}
                />
            )}
            <div
                className="absolute left-1/2 top-10 -translate-x-1/2 px-4 py-2.5 rounded-xl text-[13px] font-medium pointer-events-none"
                style={{ background: 'rgba(20,17,14,0.92)', color: '#F5F1EA', border: '1px solid rgba(245,165,36,0.5)' }}
            >
                Drag a box around {forChat ? "your meeting's chat messages" : 'what you want to ask about'}. Press Esc to cancel.
            </div>
        </div>
    );
};

export default AreaPicker;
