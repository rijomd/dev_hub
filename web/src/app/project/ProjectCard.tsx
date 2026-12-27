import { useState } from 'react';
import { useProjectSubscription } from '../utils/useProjectSubscription';
import { USER_TYPE } from '../utils/authConstants';
import { LogsPanel } from './LogsPanel';
import { InstallModal } from './InstallModal';

export const ProjectCard = ({
    project,
    runMutation,
    buildMutation,
    stopMutation,
    restartMutation,
    installMutation,
}: any) => {
    const [showLogs, setShowLogs] = useState(false);
    const [showInstall, setShowInstall] = useState(false);
    useProjectSubscription(parseInt(project.id));

    const userType = localStorage.getItem(USER_TYPE);
    const isAdmin = userType === 'organization' || userType === 'admin';

    const id = parseInt(project.id);
    const status: string = project.status;
    const isNeedsInstall = Boolean(project.addedByOrg && !project.isInstalled);

    /** Derive which action buttons to show based on current status */
    const getActions = () => {
        if (isAdmin) {
            return [];
        }

        // If project was added by organization and not yet installed locally, only show 'install'
        if (isNeedsInstall) {
            return ['install'];
        }

        switch (status) {
            case 'running':
                return ['restart', 'stop', 'logs'];
            case 'error':
                return ['restart', 'logs'];
            case 'starting':
            case 'stopping':
            case 'building':
                return ['logs']; // transitional — no actions while in-flight
            default: // stopped
                return ['run', 'build', 'logs'];
        }
    };

    const actions = getActions();

    const handleAction = (action: string) => {
        if (action === 'install') setShowInstall(true);
        if (action === 'run') runMutation.mutate(id);
        if (action === 'build') buildMutation.mutate(id);
        if (action === 'stop') stopMutation.mutate(id);
        if (action === 'restart') restartMutation.mutate(id);
        if (action === 'logs') setShowLogs(true);
    };

    const actionLabel: Record<string, string> = {
        install: '⬇ install',
        run: '▶ run',
        build: '⚙ build',
        stop: '■ stop',
        restart: '↺ restart',
        logs: '☰ logs',
    };

    const actionClass: Record<string, string> = {
        install: 'border-emerald-500 bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-300 font-medium shadow-sm hover:border-emerald-400',
        run: 'border-emerald-600/60 hover:bg-emerald-700/30 hover:text-emerald-300',
        build: 'border-amber-600/60 hover:bg-amber-700/30 hover:text-amber-300',
        stop: 'border-orange-600/60 hover:bg-orange-700/30 hover:text-orange-300',
        restart: 'border-blue-600/60 hover:bg-blue-700/30 hover:text-blue-300',
        logs: 'border-gray-600 hover:bg-gray-700/40 hover:text-white',
    };

    return (
        <>
            <div
                className={`bg-[#222222] border border-gray-700/50 rounded-xl p-5 ${
                    isNeedsInstall ? 'border-l-indigo-500' : project.borderColor
                } border-l-[3px] hover:border-gray-500 transition-colors flex flex-col justify-between`}
            >
                <div>
                    <div className="flex justify-between items-start mb-2 gap-2">
                        <div>
                            <h3 className="text-xl font-bold text-gray-100">{project.name}</h3>
                            {project.addedByOrg && (
                                <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gradient-to-r from-purple-500/25 to-indigo-500/25 text-purple-200 border border-purple-500/50 shadow-[0_0_12px_rgba(168,85,247,0.25)]">
                                    <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                                    <span>
                                        Org: <strong className="text-white">{project.organizationName || 'Organization'}</strong>
                                    </span>
                                </div>
                            )}
                        </div>
                        <span className={`px-2 py-0.5 text-xs font-semibold rounded shrink-0 ${project.tagClass}`}>
                            {project.type}
                        </span>
                    </div>

                    <div className="text-sm text-gray-400 mb-4">
                        {project.framework} · port {project.port}
                    </div>

                    <div className="flex items-center gap-2 text-sm text-gray-400 mb-4">
                        <span
                            className={`w-2.5 h-2.5 rounded-full ${
                                isNeedsInstall
                                    ? 'bg-amber-400 animate-pulse'
                                    : status === 'running'
                                    ? 'bg-emerald-500 animate-pulse'
                                    : status === 'building'
                                    ? 'bg-amber-500 animate-pulse'
                                    : status === 'error'
                                    ? 'bg-red-400'
                                    : status === 'starting'
                                    ? 'bg-blue-400 animate-pulse'
                                    : status === 'stopping'
                                    ? 'bg-orange-400 animate-pulse'
                                    : 'bg-gray-500'
                            }`}
                        />
                        <span
                            className={
                                isNeedsInstall
                                    ? 'text-amber-300 font-medium'
                                    : status === 'running'
                                    ? 'text-gray-300'
                                    : status === 'error'
                                    ? 'text-red-400'
                                    : ''
                            }
                        >
                            {isNeedsInstall ? 'Ready to Install' : status}
                        </span>
                        <span>·</span>
                        <span>{project.version}</span>
                    </div>

                    <div className={`text-[13px] text-gray-500 font-mono truncate ${actions.length > 0 ? 'mb-5' : ''}`} title={project.path}>
                        {project.path}
                    </div>
                </div>

                {actions.length > 0 && (
                    <div className="flex gap-2 mt-2 flex-wrap">
                        {actions.map((action) => (
                            <button
                                key={action}
                                onClick={() => handleAction(action)}
                                className={`px-4 py-1.5 bg-transparent border rounded-xl text-sm transition-colors ${actionClass[action]}`}
                            >
                                {actionLabel[action]}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {showLogs && (
                <LogsPanel
                    projectId={id}
                    projectName={project.name}
                    onClose={() => setShowLogs(false)}
                />
            )}

            {showInstall && (
                <InstallModal
                    project={project}
                    installMutation={installMutation}
                    onClose={() => setShowInstall(false)}
                />
            )}
        </>
    );
};
