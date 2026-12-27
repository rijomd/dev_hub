import { useState, useEffect, useRef } from 'react';
import { ACCESS_TOKEN, END_POINT_SSE } from '../utils/authConstants';
import { getItemLocalStorage } from '../utils/hooks';

interface LogLine {
    id: number;
    text: string;
    level: 'info' | 'error';
}

interface InstallModalProps {
    project: {
        id: number | string;
        name: string;
        gitUrl?: string;
        organizationName?: string;
    };
    onClose: () => void;
    onSuccess?: () => void;
    installMutation: any;
}

export const InstallModal = ({ project, onClose, onSuccess, installMutation }: InstallModalProps) => {
    const defaultPath = typeof window !== 'undefined' ? `C:\\projects\\${project.name.toLowerCase().replace(/\s+/g, '-')}` : '';
    const [localPath, setLocalPath] = useState(defaultPath);
    const [status, setStatus] = useState<'idle' | 'installing' | 'success' | 'error'>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [lines, setLines] = useState<LogLine[]>([]);

    const terminalEndRef = useRef<HTMLDivElement>(null);
    const counterRef = useRef(0);
    const esRef = useRef<EventSource | null>(null);

    const projectId = typeof project.id === 'string' ? parseInt(project.id) : project.id;

    // Auto-scroll terminal output to bottom
    useEffect(() => {
        terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [lines]);

    // Clean up SSE on unmount
    useEffect(() => {
        return () => {
            esRef.current?.close();
            esRef.current = null;
        };
    }, []);

    const startLogStream = () => {
        const token = getItemLocalStorage(ACCESS_TOKEN);
        if (!token) return;

        if (esRef.current) {
            esRef.current.close();
        }

        const url = `${END_POINT_SSE}/projects/${projectId}/logs?token=${encodeURIComponent(token)}`;
        const es = new EventSource(url);
        esRef.current = es;

        es.onmessage = (event) => {
            try {
                const payload = JSON.parse(event.data) as { line: string; level: 'info' | 'error' };
                const rawLines = payload.line.split(/\r?\n/);
                const newLines: LogLine[] = rawLines
                    .filter((l) => l.length > 0)
                    .map((text) => ({
                        id: ++counterRef.current,
                        text,
                        level: payload.level,
                    }));

                setLines((prev) => [...prev, ...newLines]);
            } catch {
                // Ignore parsing errors
            }
        };

        es.onerror = () => {
            // Stream ended or connection lost
        };
    };

    const handleInstall = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!localPath.trim()) {
            setErrorMessage('Please enter a valid local destination path.');
            return;
        }

        setErrorMessage(null);
        setStatus('installing');
        setLines([
            {
                id: ++counterRef.current,
                text: `[SYSTEM] Preparing to clone and install project '${project.name}'...`,
                level: 'info',
            },
            {
                id: ++counterRef.current,
                text: `[SYSTEM] Repository: ${project.gitUrl || 'N/A'}`,
                level: 'info',
            },
            {
                id: ++counterRef.current,
                text: `[SYSTEM] Destination directory: ${localPath.trim()}`,
                level: 'info',
            },
        ]);

        startLogStream();

        try {
            await installMutation.mutateAsync({
                id: projectId,
                localPath: localPath.trim(),
            });

            setStatus('success');
            setLines((prev) => [
                ...prev,
                {
                    id: ++counterRef.current,
                    text: `✔ Installation completed successfully!`,
                    level: 'info',
                },
            ]);

            if (onSuccess) {
                onSuccess();
            }
        } catch (err: any) {
            setStatus('error');
            const msg = err?.response?.errors?.[0]?.message || err?.message || 'Failed to install project';
            setErrorMessage(msg);
            setLines((prev) => [
                ...prev,
                {
                    id: ++counterRef.current,
                    text: `✖ Error: ${msg}`,
                    level: 'error',
                },
            ]);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={(e) => {
                if (e.target === e.currentTarget && status !== 'installing') {
                    onClose();
                }
            }}
        >
            <div className="w-full max-w-3xl bg-[#181818] border border-gray-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                {/* macOS / Terminal style title bar */}
                <div className="flex items-center justify-between px-5 py-3.5 bg-[#121212] border-b border-gray-800 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                            <span
                                onClick={() => {
                                    if (status !== 'installing') onClose();
                                }}
                                className={`w-3 h-3 rounded-full bg-red-500/80 hover:bg-red-500 cursor-pointer transition-colors ${status === 'installing' ? 'opacity-40 cursor-not-allowed' : ''}`}
                                title="Close"
                            />
                            <span className="w-3 h-3 rounded-full bg-yellow-500/80" />
                            <span className="w-3 h-3 rounded-full bg-green-500/80" />
                        </div>
                        <span className="text-sm font-mono text-gray-300 font-semibold flex items-center gap-2 ml-2">
                            <span>terminal</span>
                            <span className="text-gray-600">─</span>
                            <span>install @ {project.name}</span>
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                        {project.organizationName && (
                            <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                                Org: {project.organizationName}
                            </span>
                        )}
                        <span
                            className={`px-2 py-0.5 text-xs font-mono font-bold rounded-md ${
                                status === 'installing'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                                    : status === 'success'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : status === 'error'
                                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                    : 'bg-gray-700/50 text-gray-300'
                            }`}
                        >
                            {status.toUpperCase()}
                        </span>
                    </div>
                </div>

                {/* Git URL & Path Input Configuration */}
                <div className="p-5 bg-[#1a1a1a] border-b border-gray-800 space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                            Remote Git Repository
                        </label>
                        <div className="flex items-center gap-2 px-3.5 py-2 bg-[#121212] border border-gray-700/60 rounded-xl font-mono text-xs text-indigo-300 break-all select-all">
                            <span className="text-gray-500">git:</span>
                            <span>{project.gitUrl || 'No git URL specified'}</span>
                        </div>
                    </div>

                    <form onSubmit={handleInstall} className="space-y-3">
                        <div>
                            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">
                                Local Project Path <span className="text-emerald-400">*</span>
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={localPath}
                                    onChange={(e) => setLocalPath(e.target.value)}
                                    disabled={status === 'installing' || status === 'success'}
                                    placeholder="e.g. C:\Users\Username\Projects\my-project"
                                    className="flex-1 px-3.5 py-2 bg-[#121212] border border-gray-700/80 rounded-xl font-mono text-sm text-gray-100 placeholder-gray-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                                />
                                {status !== 'success' ? (
                                    <button
                                        type="submit"
                                        disabled={status === 'installing' || !localPath.trim()}
                                        className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-700 text-white font-medium text-sm rounded-xl transition-colors flex items-center gap-2 shrink-0 disabled:cursor-not-allowed shadow-lg shadow-emerald-950/30"
                                    >
                                        {status === 'installing' ? (
                                            <>
                                                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                Installing...
                                            </>
                                        ) : (
                                            <>
                                                <span>⬇</span> Install Now
                                            </>
                                        )}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm rounded-xl transition-colors shrink-0 shadow-lg shadow-emerald-950/30"
                                    >
                                        ✔ Done
                                    </button>
                                )}
                            </div>
                            <p className="mt-1.5 text-xs text-gray-500">
                                Specify the local directory where the repository should be cloned and dependencies installed.
                            </p>
                        </div>
                    </form>

                    {errorMessage && (
                        <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-start gap-2">
                            <span className="text-red-400 font-bold">⚠</span>
                            <span>{errorMessage}</span>
                        </div>
                    )}
                </div>

                {/* Terminal Window View */}
                <div className="flex-1 bg-[#0c0c0c] flex flex-col min-h-[260px] max-h-[380px] font-mono text-xs overflow-hidden">
                    <div className="px-4 py-1.5 bg-[#141414] border-b border-gray-800/80 text-[11px] text-gray-500 flex justify-between items-center select-none">
                        <span>bash 5.2 — output stream</span>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => setLines([])}
                                className="text-gray-500 hover:text-gray-300 transition-colors"
                            >
                                clear
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-1 select-text">
                        {lines.length === 0 ? (
                            <div className="text-gray-600 italic">
                                Ready to install. Enter your destination path above and click &quot;Install Now&quot; to begin.
                            </div>
                        ) : (
                            lines.map((l) => (
                                <div
                                    key={l.id}
                                    className={`leading-relaxed whitespace-pre-wrap break-all ${
                                        l.level === 'error'
                                            ? 'text-red-400'
                                            : l.text.startsWith('✔')
                                            ? 'text-emerald-400 font-semibold'
                                            : l.text.startsWith('[SYSTEM]')
                                            ? 'text-indigo-400'
                                            : 'text-gray-300'
                                    }`}
                                >
                                    {l.text}
                                </div>
                            ))
                        )}
                        {status === 'installing' && (
                            <div className="flex items-center gap-2 text-amber-400/90 pt-1">
                                <span className="inline-block w-2 h-4 bg-amber-400 animate-pulse" />
                                <span className="text-gray-500">Running git clone and dependency install...</span>
                            </div>
                        )}
                        <div ref={terminalEndRef} />
                    </div>
                </div>

                {/* Modal Footer */}
                <div className="flex justify-between items-center px-5 py-3 bg-[#121212] border-t border-gray-800">
                    <div className="text-xs text-gray-500">
                        {status === 'success'
                            ? '🎉 Installation complete! The project is ready to run.'
                            : status === 'installing'
                            ? 'Please wait while git clones and npm install completes.'
                            : 'Press Esc or Close once installed.'}
                    </div>
                    <button
                        onClick={onClose}
                        disabled={status === 'installing'}
                        className="px-4 py-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-300 text-xs font-medium rounded-lg transition-colors"
                    >
                        {status === 'success' ? 'Close' : 'Cancel'}
                    </button>
                </div>
            </div>
        </div>
    );
};

