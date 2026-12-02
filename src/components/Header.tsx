import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Boxes,
  Send,
  Smartphone,
  ShieldCheck,
  FileSpreadsheet,
  MessageSquare,
  ShieldAlert,
  Layers,
  BookOpen,
  Bell,
  Users,
  Database,
  Share2,
  Video,
  Mail,
  MapPin,
  MoreHorizontal,
  X,
  Eye,
  EyeOff,
  History,
  Menu,
  ScanBarcode,
  HelpCircle,
  QrCode,
  ClipboardList,
  ExternalLink,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { ActivityNotification, OfficialRole, UserProfile } from '../types';
import { AppNavTab, canUserAccessTab, OFFICIAL_ROLES } from '../utils/rolePermissions';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

export interface HeaderProps {
  activeTab: AppNavTab;
  onSelectTab: (tab: AppNavTab) => void;
  officialRole: OfficialRole;
  notifications: ActivityNotification[];
  onOpenNotifications: () => void;
  onOpenEmailConfig: () => void;
  onOpenSlocGuide: () => void;
  onOpenRealMeeting: () => void;
  onOpenTextSorter: () => void;
  onOpenDatabaseInspector: () => void;
  onOpenTeamRoster: () => void;
  onOpenAppSheetSync: () => void;
  onOpenGoogleWorkspace: () => void;
  onOpenProfile: () => void;
  userName: string;
  currentUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  currentHubCode: string;
  currentHubName: string;
  showAstroMotion: boolean;
  onToggleAstroMotion: () => void;
}

export const NAV_ITEMS: Array<{
  id: AppNavTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dash', icon: BarChart3 },
  { id: 'data_management', label: 'Data Excel', shortLabel: 'Excel', icon: Database },
  { id: 'master_sku', label: 'Master SKU', shortLabel: 'Master', icon: Boxes },
  { id: 'leader_pull', label: 'Leader Pull', shortLabel: 'Pull', icon: Send },
  { id: 'counting', label: 'Counting', shortLabel: 'Count', icon: Smartphone },
  { id: 'counting_history', label: 'Riwayat Hitung', shortLabel: 'History', icon: History },
  { id: 'ta_audit', label: 'TA Audit Hub', shortLabel: 'Audit', icon: ShieldCheck },
  { id: 'warehouse_ops', label: 'Scan WMS', shortLabel: 'WMS', icon: ScanBarcode },
  { id: 'qr_sloc_studio', label: 'QR & Label SLOC', shortLabel: 'QR/SLOC', icon: QrCode },
  { id: 'compliance_notes', label: 'Compliance & Noted', shortLabel: 'Notes', icon: ClipboardList },
  { id: 'reports', label: 'Progress & Laporan', shortLabel: 'Report', icon: FileSpreadsheet },
  { id: 'jbg_chat', label: 'JBG Chat & Musik', shortLabel: 'Chat', icon: MessageSquare },
  { id: 'super_admin', label: 'Super Admin', shortLabel: 'Admin', icon: ShieldAlert },
  { id: 'legacy_msltc', label: 'MSLTC v5 & Asset', shortLabel: 'MSLTC', icon: Layers },
  { id: 'tutorial', label: 'Tutorial Hub', shortLabel: 'Guide', icon: HelpCircle },
];

export const DesktopSidebar: React.FC<{
  activeTab: AppNavTab;
  onSelectTab: (tab: AppNavTab) => void;
  officialRole: OfficialRole;
  currentHubCode: string;
  currentHubName: string;
  showAstroMotion: boolean;
  onOpenSlocGuide: () => void;
  onOpenTeamRoster: () => void;
  onOpenGoogleWorkspace: () => void;
  onOpenAppSheetSync: () => void;
}> = ({
  activeTab,
  onSelectTab,
  officialRole,
  currentHubCode,
  currentHubName,
  showAstroMotion,
  onOpenSlocGuide,
  onOpenTeamRoster,
  onOpenGoogleWorkspace,
  onOpenAppSheetSync,
}) => {
  const visibleTabs = NAV_ITEMS.filter((t) => canUserAccessTab(officialRole, t.id));
  const roleMeta = OFFICIAL_ROLES[officialRole];
  const isCountingOnlyRole = officialRole === 'ic' || officialRole === 'qa';

  return (
    <aside
      className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-slate-900 text-white border-r border-slate-800 sticky top-0 h-screen"
      aria-label="Sidebar Navigasi Utama"
    >
      {/* Brand Block */}
      <button
        type="button"
        onClick={() => onSelectTab(visibleTabs[0]?.id || 'dashboard')}
        className="px-5 py-4 border-b border-slate-800 flex items-center gap-3 text-left cursor-pointer hover:bg-slate-800/40 transition-colors"
      >
        <img
          src="/assets/aistudio/airo-delivery-3d_654c5ecd.png"
          alt="Logo TA HUB JBG"
          className={`w-11 h-11 rounded-xl object-contain shrink-0 drop-shadow-md ${showAstroMotion ? 'animate-astro-float' : ''}`}
        />
        <div className="min-w-0">
          <div className="font-bold text-base tracking-tight text-white truncate">TA HUB DCC JBG</div>
          <div className="text-[11px] text-sky-300 font-medium truncate">
            [{currentHubCode}] {currentHubName}
          </div>
        </div>
      </button>

      {/* Role Status Pill */}
      <div className="px-4 pt-3 pb-2">
        <div className={`text-[11px] font-bold px-3 py-1.5 rounded-xl border ${roleMeta.badgeColor}`}>
          Role Aktif: {roleMeta.label}
        </div>
      </div>

      {/* Role-Scoped Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Menu Operasional">
        {visibleTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors text-left cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Quick Utilities */}
      <div className="p-3 border-t border-slate-800 space-y-1.5 text-xs">
        <button
          type="button"
          onClick={onOpenSlocGuide}
          className="w-full px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 text-sky-300 font-semibold flex items-center gap-2 cursor-pointer"
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Panduan SLOC Rak</span>
        </button>

        <a
          href="https://dash.astronauts.id"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full px-3 py-2 rounded-xl bg-blue-900/40 hover:bg-blue-900/60 text-sky-200 font-semibold flex items-center justify-between text-xs cursor-pointer border border-blue-500/30"
          title="Portal login dash.astronauts.id khusus leader"
        >
          <span className="truncate">dash.astronauts.id (Leader)</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>

        {!isCountingOnlyRole && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenGoogleWorkspace}
              className="px-2.5 py-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-teal-300 font-semibold flex items-center justify-center gap-1 cursor-pointer"
              title="Google Workspace & Cloud SQL"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Cloud</span>
            </button>
            <button
              type="button"
              onClick={onOpenTeamRoster}
              className="px-2.5 py-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 text-blue-300 font-semibold flex items-center justify-center gap-1 cursor-pointer"
              title="Direktori Tim Hub"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Tim</span>
            </button>
            <button
              type="button"
              onClick={onOpenAppSheetSync}
              className="col-span-2 px-2.5 py-1.5 rounded-xl bg-slate-800/40 hover:bg-slate-800 text-amber-300 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Sync AppSheet</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  officialRole,
  notifications,
  onOpenNotifications,
  onOpenEmailConfig,
  onOpenSlocGuide,
  onOpenRealMeeting,
  onOpenTextSorter,
  onOpenDatabaseInspector,
  onOpenTeamRoster,
  onOpenAppSheetSync,
  onOpenGoogleWorkspace,
  onOpenProfile,
  userName,
  currentUser,
  userProfile,
  currentHubCode,
  currentHubName,
  showAstroMotion,
  onToggleAstroMotion,
}) => {
  const unreadCount = notifications.filter((n) => !n.read).length;
  const [liveTime, setLiveTime] = useState('');
  const [liveDate, setLiveDate] = useState('');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setLiveDate(
        new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(now)
      );
      setLiveTime(
        `${new Intl.DateTimeFormat('id-ID', {
          timeZone: 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(now)} WIB`
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const visibleTabs = NAV_ITEMS.filter((t) => canUserAccessTab(officialRole, t.id));
  const roleMeta = OFFICIAL_ROLES[officialRole];
  const isCountingOnlyRole = officialRole === 'ic' || officialRole === 'qa';
  const currentTabMeta = NAV_ITEMS.find((t) => t.id === activeTab) || visibleTabs[0];

  // For mobile fixed bottom nav: show up to 4 direct tabs + Menu drawer if > 4 tabs
  const needsMobileOverflow = visibleTabs.length > 4;
  const bottomBarTabs = needsMobileOverflow ? visibleTabs.slice(0, 4) : visibleTabs;

  return (
    <>
      <OfflineIndicator />
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          {/* Left: Mobile Brand / Desktop Page Title + Live WIB Clock */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTab(visibleTabs[0]?.id || 'dashboard')}
              className="lg:hidden flex items-center gap-2 text-left shrink-0 cursor-pointer"
            >
              <img
                src="/assets/aistudio/airo-delivery-3d_654c5ecd.png"
                alt="Logo TA HUB JBG"
                className={`w-9 h-9 rounded-lg object-contain drop-shadow ${showAstroMotion ? 'animate-astro-float' : ''}`}
              />
              <div className="min-w-0">
                <span className="font-bold text-sm text-white block leading-tight truncate">
                  TA HUB DCC
                </span>
                <span className="text-[10px] text-sky-300 font-semibold block truncate">
                  {currentHubCode} · {roleMeta.shortLabel}
                </span>
              </div>
            </button>

            <div className="lg:hidden flex items-center px-2 py-1 rounded-lg bg-slate-800/80 border border-slate-700/80 text-[11px] font-mono tabular-nums text-amber-300 font-semibold whitespace-nowrap">
              {liveTime || '--:--:-- WIB'}
            </div>

            <div className="hidden lg:flex items-center gap-3 min-w-0">
              {currentTabMeta && (
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <currentTabMeta.icon className="w-4 h-4 text-sky-400" />
                  <span>{currentTabMeta.label}</span>
                </div>
              )}
              <span className="text-slate-600">|</span>
              <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-400">
                <span>{liveDate}</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-semibold">{liveTime}</span>
              </div>
            </div>
          </div>

          {/* Right: Hub Pill, PWA Install, Workspace Tools, Notifications, Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenProfile}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>[{currentHubCode}]</span>
              <span className="hidden xl:inline truncate max-w-[140px]">{currentHubName}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAstroMotion}
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs cursor-pointer"
              title={showAstroMotion ? 'Matikan animasi logo Astro' : 'Aktifkan animasi logo Astro'}
            >
              {showAstroMotion ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>Astro</span>
            </button>

            {isCountingOnlyRole ? (
              <button
                type="button"
                onClick={onOpenSlocGuide}
                className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">SLOC</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setToolsOpen(!toolsOpen)}
                className="hidden md:flex min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold items-center gap-1.5 cursor-pointer"
              >
                {toolsOpen ? <X className="w-3.5 h-3.5" /> : <MoreHorizontal className="w-3.5 h-3.5" />}
                <span>Tools</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Notifikasi"
              className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 relative flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-rose-500 text-white font-bold text-[10px] w-4 h-4 rounded-full flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenProfile}
              className="flex items-center gap-2 pl-2 border-l border-slate-700 cursor-pointer text-left"
            >
              {(userProfile?.avatarUrl || userProfile?.photoUrl || currentUser?.photoURL) ? (
                <img
                  src={userProfile?.avatarUrl || userProfile?.photoUrl || currentUser?.photoURL || undefined}
                  alt={userProfile?.fullName || userName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-sky-400 object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white">
                  {(userProfile?.fullName || userName).slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="hidden md:block">
                <span className="block text-xs font-bold text-white max-w-[120px] truncate">
                  {userProfile?.fullName || userName}
                </span>
                <span className="block text-[10px] text-slate-400 whitespace-nowrap">
                  {roleMeta.shortLabel}
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* Collapsible Workspace Tools Bar (Management / TA Roles Only) */}
        {!isCountingOnlyRole && toolsOpen && (
          <div className="bg-slate-950 border-t border-slate-800 px-4 sm:px-6 lg:px-8 py-2.5">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenGoogleWorkspace(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Google Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenAppSheetSync(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Sync AppSheet</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenTextSorter(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Sortir Teks</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenSlocGuide(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>SLOC Guide</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenTeamRoster(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Direktori Tim</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenDatabaseInspector(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Database Viewer</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenRealMeeting(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-purple-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Hub Meeting</span>
              </button>
              <button
                type="button"
                onClick={() => { setToolsOpen(false); onOpenEmailConfig(); }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email Alert</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Fixed Bottom Tab Bar (Role-Scoped, >= 44px touch hitboxes) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-1.5 flex items-center justify-around"
        aria-label="Navigasi Mobile"
      >
        {bottomBarTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSelectTab(item.id);
              }}
              className={`min-h-[44px] flex-1 max-w-[92px] py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                isActive ? 'text-sky-400 bg-slate-800/80' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}

        {needsMobileOverflow && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`min-h-[44px] flex-1 max-w-[92px] py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
              mobileMenuOpen ? 'text-sky-400 bg-slate-800' : 'text-slate-400 hover:text-white'
            }`}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span>Lainnya</span>
          </button>
        )}
      </nav>

      {/* Mobile Overflow Menu Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex flex-col justify-end pb-16"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="bg-slate-900 border-t border-slate-800 rounded-t-3xl p-4 space-y-3 text-white max-h-[75vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">Semua Menu Role: {roleMeta.label}</div>
                <div className="text-[11px] text-slate-400">{liveDate} · {liveTime}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleTabs.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'bg-slate-800 text-slate-200 border-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {!isCountingOnlyRole && (
              <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenSlocGuide(); }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 text-sky-300 font-semibold flex items-center gap-2"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Panduan SLOC</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenTeamRoster(); }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 text-blue-300 font-semibold flex items-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  <span>Direktori Tim</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenGoogleWorkspace(); }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 text-teal-300 font-semibold flex items-center gap-2"
                >
                  <Layers className="w-4 h-4" />
                  <span>Google Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenAppSheetSync(); }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 text-amber-300 font-semibold flex items-center gap-2"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Sync AppSheet</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
