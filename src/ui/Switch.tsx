interface SwitchProps { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean; title?: string }

export function Switch({ on, onChange, label, disabled, title }: SwitchProps) {
    return (
        <button
            role="switch"
            aria-checked={on}
            aria-label={label}
            title={title}
            disabled={disabled}
            onClick={() => onChange(!on)}
            className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? 'bg-accent-primary' : 'bg-neutral-500/40'}`}
        >
            <span className={`absolute top-[3px] h-3 w-3 rounded-full bg-white shadow transition-[left] ${on ? 'left-[17px]' : 'left-[3px]'}`} />
        </button>
    );
}
