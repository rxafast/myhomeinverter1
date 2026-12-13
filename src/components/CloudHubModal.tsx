import React, { useCallback, useEffect, useState } from 'react';
import {
  BatteryCharging,
  GitMerge,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Router,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import {
  bindUserDeviceCloud,
  changeAccountPassword,
  CloudLoginSession,
  CloudUserProfile,
  CountryOption,
  fetchActiveLogins,
  fetchCloudUserProfile,
  fetchCountriesList,
  fetchTimeZonesList,
  readCloudEndpoint,
  revokeLoginSession,
  saveCloudUserProfile,
  sendInverterCommand,
  unbindUserDeviceCloud,
} from '../utils/inverterzoneApi';
import { InverterZoneAccountSession } from '../utils/inverterzoneAuth';

interface CloudHubModalProps {
  open: boolean;
  deviceId: string;
  accountSession: InverterZoneAccountSession | null;
  onOpenAccountLogin: () => void;
  onClose: () => void;
}

type HubTab = 'sharing' | 'bms' | 'dualpv' | 'account';

export const CloudHubModal: React.FC<CloudHubModalProps> = ({
  open,
  deviceId,
  accountSession,
  onOpenAccountLogin,
  onClose,
}) => {
  const [tab, setTab] = useState<HubTab>('sharing');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Sharing state
  const [sharedList, setSharedList] = useState<Array<Record<string, unknown>>>([]);
  const [shareEmail, setShareEmail] = useState('');
  const [shareLevel, setShareLevel] = useState('1');
  const [ownerStatus, setOwnerStatus] = useState<string | null>(null);

  // BMS state
  const [bmsDevices, setBmsDevices] = useState<Array<Record<string, unknown>>>([]);

  // Dual-PV state
  const [dualPvDevices, setDualPvDevices] = useState<Array<Record<string, unknown>>>([]);
  const [dualPvQuery, setDualPvQuery] = useState('');
  const [dualPvSearchRes, setDualPvSearchRes] = useState<Array<Record<string, unknown>>>([]);

  // Account, Active Logins & Device Binding state
  const [activeLogins, setActiveLogins] = useState<CloudLoginSession[]>([]);
  const [profile, setProfile] = useState<CloudUserProfile>({
    name: '',
    email: '',
    mobileNo: '',
    city: '',
    country: 'PK',
    timezone: 'Asia/Karachi',
  });
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [timezones, setTimezones] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState('');
  const [bindMac, setBindMac] = useState('');
  const [bindName, setBindName] = useState('');
  const [bindBrand, setBindBrand] = useState('Fronus');
  const [bindModel, setBindModel] = useState('');
  const [confirmUnbind, setConfirmUnbind] = useState(false);

  const loadTabData = useCallback(async () => {
    if (!accountSession?.token) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      if (tab === 'sharing') {
        const [shares, owner] = await Promise.all([
          readCloudEndpoint<unknown>('accessShareDevices', {}, accountSession.token),
          readCloudEndpoint<Record<string, unknown>>(
            'checkOwnerAccess',
            { deviceId: deviceId.toUpperCase() },
            accountSession.token
          ).catch(() => null),
        ]);
        const rows = Array.isArray(shares)
          ? shares
          : shares && typeof shares === 'object' && Array.isArray((shares as { data?: unknown[] }).data)
            ? (shares as { data: unknown[] }).data
            : [];
        setSharedList(
          rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        );
        if (owner && typeof owner === 'object') {
          setOwnerStatus(
            typeof owner.msg === 'string'
              ? owner.msg
              : owner.code === 'Y'
                ? 'Account verified as device owner'
                : 'Shared / guest access'
          );
        }
      } else if (tab === 'bms') {
        const raw = await readCloudEndpoint<unknown>('getBmsDevices', {}, accountSession.token);
        const rows = Array.isArray(raw)
          ? raw
          : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
            ? (raw as { data: unknown[] }).data
            : [];
        setBmsDevices(
          rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        );
      } else if (tab === 'dualpv') {
        const raw = await readCloudEndpoint<unknown>(
          'getDualPVDevices',
          { pageNumber: '1' },
          accountSession.token
        );
        const rows = Array.isArray(raw)
          ? raw
          : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
            ? (raw as { data: unknown[] }).data
            : [];
        setDualPvDevices(
          rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        );
      } else {
        const [logins, userData, countryOpts, tzOpts] = await Promise.all([
          fetchActiveLogins(accountSession.token).catch(() => []),
          fetchCloudUserProfile(accountSession.token).catch(() => null),
          countries.length === 0 ? fetchCountriesList().catch(() => []) : Promise.resolve(countries),
          timezones.length === 0 ? fetchTimeZonesList().catch(() => []) : Promise.resolve(timezones),
        ]);
        setActiveLogins(logins);
        if (userData) setProfile(userData);
        if (countryOpts.length > 0) setCountries(countryOpts);
        if (tzOpts.length > 0) setTimezones(tzOpts);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to fetch cloud fleet data');
    } finally {
      setLoading(false);
    }
  }, [accountSession?.token, tab, deviceId, countries, timezones]);

  useEffect(() => {
    if (open && accountSession?.token) {
      void loadTabData();
    }
  }, [open, accountSession?.token, loadTabData]);

  if (!open) return null;

  const handleAddAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountSession?.token || !shareEmail.trim()) return;
    setLoading(true);
    try {
      const res = await sendInverterCommand(accountSession.token, 'addAccess', {
        deviceId: deviceId.toUpperCase(),
        email: shareEmail.trim(),
        value: shareLevel,
      });
      setStatusMsg(res.msg);
      setShareEmail('');
      void loadTabData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to grant access');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveAccess = async (accessId: string) => {
    if (!accountSession?.token) return;
    try {
      const res = await sendInverterCommand(accountSession.token, 'removeAcess', {
        value: accessId,
      });
      setStatusMsg(res.msg);
      void loadTabData();
    } catch {}
  };

  const handleLeaveShared = async (accessId: string) => {
    if (!accountSession?.token) return;
    try {
      const res = await sendInverterCommand(accountSession.token, 'leaveSharedDevice', {
        value: accessId,
      });
      setStatusMsg(res.msg);
      void loadTabData();
    } catch {}
  };

  const handleSearchDualPv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountSession?.token || !dualPvQuery.trim()) return;
    setLoading(true);
    try {
      const raw = await readCloudEndpoint<unknown>(
        'searchDualPvDevice',
        { deviceId: dualPvQuery.trim().toUpperCase() },
        accountSession.token
      );
      const rows = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
          ? (raw as { data: unknown[] }).data
          : raw && typeof raw === 'object'
            ? [raw]
            : [];
      setDualPvSearchRes(
        rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLinkDualPv = async (targetMac: string) => {
    if (!accountSession?.token) return;
    try {
      const res = await sendInverterCommand(accountSession.token, 'addDualPvDevice', {
        deviceId: deviceId.toUpperCase(),
        value: targetMac.trim().toUpperCase(),
      });
      setStatusMsg(res.msg);
      setDualPvSearchRes([]);
      setDualPvQuery('');
      void loadTabData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to link Dual-PV device');
    }
  };

  const handleUnlinkDualPv = async (targetMac: string) => {
    if (!accountSession?.token) return;
    try {
      const res = await sendInverterCommand(accountSession.token, 'removeDualPv', {
        deviceId: targetMac.trim().toUpperCase(),
      });
      setStatusMsg(res.msg);
      void loadTabData();
    } catch {}
  };

  const handleRevokeSession = async (loginId: string) => {
    if (!accountSession?.token) return;
    try {
      const res = await revokeLoginSession(accountSession.token, loginId);
      setStatusMsg(res.msg);
      if (res.accepted) {
        setActiveLogins((prev) => prev.filter((item) => item.id !== loginId));
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to remove login session');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountSession?.token) return;
    setLoading(true);
    try {
      const res = await saveCloudUserProfile(accountSession.token, profile);
      setStatusMsg(res.accepted ? 'Cloud account profile updated' : res.msg);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountSession?.token || !newPassword.trim()) return;
    setLoading(true);
    try {
      const res = await changeAccountPassword(accountSession.token, newPassword.trim());
      setStatusMsg(res.msg);
      if (res.accepted) setNewPassword('');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  const handleBindDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountSession?.token || !bindMac.trim()) return;
    setLoading(true);
    try {
      const res = await bindUserDeviceCloud(accountSession.token, {
        deviceId: bindMac,
        name: bindName || bindMac.toUpperCase(),
        brand: bindBrand,
        model: bindModel || 'Inverter',
      });
      setStatusMsg(res.msg);
      if (res.accepted) {
        setBindMac('');
        setBindName('');
        setBindModel('');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to register inverter MAC');
    } finally {
      setLoading(false);
    }
  };

  const handleUnbindCurrentDevice = async () => {
    if (!accountSession?.token) return;
    if (!confirmUnbind) {
      setConfirmUnbind(true);
      setTimeout(() => setConfirmUnbind(false), 5000);
      return;
    }
    setConfirmUnbind(false);
    setLoading(true);
    try {
      const res = await unbindUserDeviceCloud(accountSession.token, deviceId);
      setStatusMsg(res.msg);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to unbind device');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161D25] border-t sm:border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Cloud Fleet · BMS · Dual-PV &amp; Account
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cloud Hub"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!accountSession ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Sign in with your InverterZone account to manage shared device access, BMS packs, Dual-PV links, and active mobile sessions.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAccountLogin();
              }}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in to InverterZone</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'sharing', label: 'Sharing', Icon: Share2 },
                    { id: 'bms', label: 'BMS Packs', Icon: BatteryCharging },
                    { id: 'dualpv', label: 'Dual-PV', Icon: GitMerge },
                    { id: 'account', label: 'Account & Logins', Icon: UserCog },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      tab === item.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-[#1E2732] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <item.Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void loadTabData()}
                disabled={loading}
                aria-label="Refresh hub"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-100 dark:bg-[#1E2732] flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {statusMsg && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {statusMsg}
              </p>
            )}

            {tab === 'sharing' && (
              <div className="space-y-4">
                {ownerStatus && (
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>
                      {deviceId}: {ownerStatus}
                    </span>
                  </p>
                )}

                <form onSubmit={handleAddAccess} className="flex flex-col sm:flex-row gap-2 text-xs">
                  <input
                    type="email"
                    required
                    value={shareEmail}
                    onChange={(e) => setShareEmail(e.target.value)}
                    placeholder="Share inverter with user email..."
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <select
                    value={shareLevel}
                    onChange={(e) => setShareLevel(e.target.value)}
                    aria-label="Access permission"
                    className="min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="1">View &amp; Monitor</option>
                    <option value="2">Full Remote Control</option>
                  </select>
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Grant Access</span>
                  </button>
                </form>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto text-xs">
                  {sharedList.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      {loading ? 'Loading shared devices...' : 'No shared access links configured.'}
                    </p>
                  ) : (
                    sharedList.map((item, idx) => {
                      const accessId = String(item.id ?? item.value ?? idx);
                      const label = String(item.email ?? item.name ?? item.mac ?? item.deviceId ?? accessId);
                      const sub = String(item.mac ?? item.deviceId ?? '');
                      const isOwner = item.isOwner === true || item.owner === true;
                      return (
                        <div key={accessId} className="py-2.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">{label}</p>
                            {sub && (
                              <p className="font-mono text-slate-500 dark:text-slate-400">{sub}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void (isOwner ? handleRemoveAccess(accessId) : handleLeaveShared(accessId))
                            }
                            className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-[#1E2732] hover:text-rose-500 font-semibold cursor-pointer shrink-0"
                          >
                            {isOwner ? 'Revoke' : 'Leave'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'bms' && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
                {loading && bmsDevices.length === 0 ? (
                  <div className="py-8 flex justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                  </div>
                ) : bmsDevices.length === 0 ? (
                  <p className="py-6 text-center text-slate-500">
                    No dedicated cloud BMS battery packs linked to this account.
                  </p>
                ) : (
                  bmsDevices.map((bms, idx) => (
                    <div key={idx} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {String(bms.name ?? bms.mac ?? bms.deviceId ?? `BMS Pack ${idx + 1}`)}
                        </p>
                        <p className="font-mono tabular-nums text-slate-500 mt-0.5">
                          {String(bms.mac ?? bms.deviceId ?? '')}
                          {bms.battType ? ` · ${String(bms.battType)}` : ''}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {bms.battPercent != null ? `${bms.battPercent}% · ` : ''}
                        {bms.battV != null ? `${bms.battV}V` : 'Linked'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'dualpv' && (
              <div className="space-y-4">
                <form onSubmit={handleSearchDualPv} className="flex gap-2 text-xs">
                  <input
                    type="text"
                    value={dualPvQuery}
                    onChange={(e) => setDualPvQuery(e.target.value)}
                    placeholder="Enter companion Dual-PV MAC ID..."
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-sky-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Find MAC</span>
                  </button>
                </form>

                {dualPvSearchRes.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#1E2732] space-y-2 text-xs">
                    {dualPvSearchRes.map((resItem, idx) => {
                      const mac = String(resItem.mac ?? resItem.deviceId ?? dualPvQuery).toUpperCase();
                      return (
                        <div key={idx} className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {String(resItem.name ?? mac)} ({mac})
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleLinkDualPv(mac)}
                            className="min-h-[36px] px-3 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Link Dual-PV
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto text-xs">
                  {dualPvDevices.length === 0 ? (
                    <p className="py-6 text-center text-slate-500">
                      {loading ? 'Loading Dual-PV inverters...' : 'No Dual-PV companion groups configured.'}
                    </p>
                  ) : (
                    dualPvDevices.map((dp, idx) => {
                      const mac = String(dp.mac ?? dp.deviceId ?? idx);
                      return (
                        <div key={mac} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {String(dp.name ?? mac)}
                            </p>
                            <p className="font-mono text-slate-500">{mac}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleUnlinkDualPv(mac)}
                            aria-label={`Remove ${mac}`}
                            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'account' && (
              <div className="space-y-5 max-h-[62vh] overflow-y-auto pr-1 text-xs">
                {/* Active Logins Manager */}
                <div className="space-y-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-emerald-500" />
                    <span>Active Logged-In Devices ({activeLogins.length})</span>
                  </h3>
                  {activeLogins.length === 0 ? (
                    <p className="text-slate-500 py-2">
                      {loading ? 'Loading active logins...' : 'No active mobile/web login records returned.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {activeLogins.map((sess) => (
                        <div key={sess.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {sess.deviceName}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">Session ID {sess.id}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRevokeSession(sess.id)}
                            className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-[#1E2732] hover:text-rose-500 font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Sign Out</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cloud User Profile */}
                <form onSubmit={handleSaveProfile} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <UserCog className="w-4 h-4 text-sky-500" />
                    <span>Cloud Account Profile</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={profile.name}
                      onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Full Name"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <input
                      type="email"
                      value={profile.email}
                      onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                      placeholder="Email Address"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={profile.mobileNo}
                      onChange={(e) => setProfile((p) => ({ ...p, mobileNo: e.target.value }))}
                      placeholder="Mobile Number"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={profile.city}
                      onChange={(e) => setProfile((p) => ({ ...p, city: e.target.value }))}
                      placeholder="City"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <select
                      aria-label="Account Country"
                      value={profile.country}
                      onChange={(e) => setProfile((p) => ({ ...p, country: e.target.value }))}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    >
                      {countries.length === 0 ? (
                        <option value={profile.country || 'PK'}>{profile.country || 'PK'}</option>
                      ) : (
                        countries.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))
                      )}
                    </select>
                    <select
                      aria-label="Account Timezone"
                      value={profile.timezone}
                      onChange={(e) => setProfile((p) => ({ ...p, timezone: e.target.value }))}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                    >
                      {timezones.length === 0 ? (
                        <option value={profile.timezone || 'Asia/Karachi'}>
                          {profile.timezone || 'Asia/Karachi'}
                        </option>
                      ) : (
                        timezones.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Cloud Profile</span>
                  </button>
                </form>

                {/* Register / Remove Dongle on Cloud Account */}
                <form onSubmit={handleBindDevice} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Router className="w-4 h-4 text-amber-500" />
                      <span>Register / Unbind Cloud Dongle</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => void handleUnbindCurrentDevice()}
                      className={`min-h-[34px] px-3 rounded-lg font-semibold cursor-pointer ${
                        confirmUnbind
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 dark:bg-[#1E2732] text-rose-500'
                      }`}
                    >
                      {confirmUnbind ? `Confirm Unbind ${deviceId}` : `Unbind ${deviceId}`}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={bindMac}
                      onChange={(e) => setBindMac(e.target.value)}
                      placeholder="Dongle MAC"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={bindName}
                      onChange={(e) => setBindName(e.target.value)}
                      placeholder="Site Name"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={bindBrand}
                      onChange={(e) => setBindBrand(e.target.value)}
                      placeholder="Brand"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={bindModel}
                      onChange={(e) => setBindModel(e.target.value)}
                      placeholder="Model"
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-sky-600 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Bind Dongle to Account</span>
                  </button>
                </form>

                {/* Password Update */}
                <form onSubmit={handleChangePassword} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-violet-500" />
                    <span>Change Account Password</span>
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new InverterZone password..."
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-[#121820] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={loading || !newPassword.trim()}
                      className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Update Password
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
