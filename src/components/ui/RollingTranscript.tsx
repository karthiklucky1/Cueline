import React, { useEffect, useRef } from 'react';

interface RollingTranscriptProps {
    text: string;
    isActive?: boolean;
}

/**
 * RollingTranscript - A single-line horizontally scrolling transcript bar
 * 
 * Displays real-time speech transcription as a smooth left-scrolling text track.
 * Features:
 * - Fixed height, single line only
 * - Text flows from right to left as new words arrive
 * - Edge fade gradients for visual polish
 */
const RollingTranscript: React.FC<RollingTranscriptProps> = ({ text, isActive = true }) => {
    const containerRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to the end when text updates
    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.scrollLeft = containerRef.current.scrollWidth;
        }
    }, [text]);

    if (!text) return null;

    return (
        <div className="relative w-[92%] mx-auto pt-2 flex items-center gap-2">
            {/* Cueline: label + bright, readable text (was faint grey italics) */}
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-semibold uppercase tracking-wider">Them</span>
            {/* Scrolling Container */}
            <div
                ref={containerRef}
                className="flex-1 overflow-hidden whitespace-nowrap text-right scroll-smooth"
                style={{
                    maskImage: 'linear-gradient(to right, transparent, black 8%, black 100%)'
                }}
            >
                <span className="inline-flex items-center text-[15px] text-white/95 font-medium leading-8 transition-all duration-300">
                    {text}
                    {isActive && (
                        <span className="inline-flex items-center ml-2">
                            <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse" />
                        </span>
                    )}
                </span>
            </div>
        </div>
    );
};

export default RollingTranscript;
