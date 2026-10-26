import { USER_TYPE } from '../utils/authConstants';

export type TabKey = 'active' | 'add' | 'console' | 'members' | 'organizations';

type TabsProps = {
    activeTab: TabKey;
    setActiveTab: (tab: TabKey) => void;
};

const TAB_STYLE_ACTIVE = 'border-emerald-500 text-emerald-500';
const TAB_STYLE_INACTIVE = 'border-transparent text-gray-400 hover:text-gray-200';

export const Tabs = ({ activeTab, setActiveTab }: TabsProps) => {
    const userType = localStorage.getItem(USER_TYPE);
    const isOrg = userType === 'organization';
    const isDev = userType === 'dev';

    const tabs: { key: TabKey; label: string }[] = [
        { key: 'active', label: 'projects' },
        { key: 'add', label: '+ add project' },
        { key: 'console', label: 'console' },
        ...(isOrg ? [{ key: 'members' as TabKey, label: 'members' }] : []),
        ...(isDev ? [{ key: 'organizations' as TabKey, label: 'organizations' }] : []),
    ];

    return (
        <div className="flex gap-6 h-full text-sm font-medium">
            {tabs.map(({ key, label }) => (
                <button
                    key={key}
                    onClick={() => setActiveTab(key)}
                    className={`h-full border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === key ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE
                        }`}
                >
                    {label}
                </button>
            ))}
        </div>
    );
};
