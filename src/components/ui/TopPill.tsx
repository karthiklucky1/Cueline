import { ChevronUp, ChevronDown, Pause, Play, Square, RotateCcw, X } from "lucide-react";
import icon from "../icon.png";

// Cueline top bar. Always visible during a session, even when the panel is minimized.
//   Live:    [logo] [Minimize/Show] [Pause/Continue] [End]
//   Ended:   [logo] Session saved [New session] [Close]

interface TopPillProps {
    expanded: boolean;
    paused: boolean;
    ended: boolean;
    onToggle: () => void;
    onPauseToggle: () => void;
    onEnd: () => void;
    onStartNew: () => void;
    onClose: () => void;
}

const round = `
  h-8 rounded-full flex items-center justify-center gap-1.5
  interaction-base interaction-press transition-colors
`;

export default function TopPill({ expanded, paused, ended, onToggle, onPauseToggle, onEnd, onStartNew, onClose }: TopPillProps) {
    return (
        <div className="flex justify-center mt-2 select-none z-50">
            <div
                className="
          draggable-area
          flex items-center gap-1.5
          rounded-full
          bg-[#1E1E1E]/85
          backdrop-blur-md
          border border-white/10
          shadow-lg shadow-black/20
          pl-1.5 pr-1.5 py-1.5
          transition-all duration-300 ease-sculpted
          hover:bg-[#1E1E1E]/95 hover:border-white/15
        "
            >
                <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center relative">
                    <img
                        src={icon}
                        alt="Cueline"
                        className="w-[24px] h-[24px] object-contain opacity-90"
                        draggable="false"
                        onDragStart={(e) => e.preventDefault()}
                    />
                    {!ended && (
                        <span
                            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#1E1E1E] ${paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}`}
                            title={paused ? 'Paused' : 'Listening'}
                        />
                    )}
                </div>

                {ended ? (
                    <>
                        <span className="px-2 text-[12px] text-slate-300">Session saved</span>
                        <button
                            onClick={onStartNew}
                            className={`${round} px-3 text-[12px] font-medium bg-amber-500/15 text-amber-200 hover:bg-amber-500/25`}
                            title="Start a new session"
                        >
                            <RotateCcw className="w-3.5 h-3.5" /> New session
                        </button>
                        <button
                            onClick={onClose}
                            className={`${round} w-8 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white`}
                            title="Close and go back to Cueline"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </>
                ) : (
                    <>
                        <button
                            onClick={onToggle}
                            className={`${round} px-3 text-[12px] font-medium bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white`}
                            title={expanded ? 'Minimize to this bar (keeps listening)' : 'Show answers'}
                        >
                            {expanded ? <ChevronUp className="w-3.5 h-3.5 opacity-70" /> : <ChevronDown className="w-3.5 h-3.5 opacity-70" />}
                            <span className="tracking-wide">{expanded ? 'Minimize' : 'Show'}</span>
                        </button>

                        <button
                            onClick={onPauseToggle}
                            className={`${round} px-3 text-[12px] font-medium ${paused ? 'bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25' : 'bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white'}`}
                            title={paused ? 'Continue listening in this session' : 'Pause listening (keeps this session)'}
                        >
                            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                            <span>{paused ? 'Continue' : 'Pause'}</span>
                        </button>

                        <button
                            onClick={onEnd}
                            className={`${round} w-8 bg-white/5 text-white hover:bg-red-500/15 hover:text-red-400`}
                            title="End session (saves it; this bar stays so you can start again)"
                        >
                            <Square className="w-3 h-3 fill-current opacity-80" />
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
