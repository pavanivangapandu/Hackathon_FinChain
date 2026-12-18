import React, { useEffect, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import type { PublicUser } from '../types.ts';
import { apiRequest, roleDisplayName } from '../lib/format.ts';

interface ProfileAndDirectoryPanelProps {
  user: PublicUser;
  token: string;
  onUserUpdated: (updated: PublicUser) => void;
}

export const ProfileAndDirectoryPanel: React.FC<ProfileAndDirectoryPanelProps> = ({
  user,
  token,
  onUserUpdated,
}) => {
  const [name, setName] = useState(user.name);
  const [organization, setOrganization] = useState(user.organization ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [address, setAddress] = useState(user.address ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [contacts, setContacts] = useState<PublicUser[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [roleFilter, setRoleFilter] = useState<'all' | 'borrower' | 'lender' | 'auditor'>('all');

  useEffect(() => {
    setName(user.name);
    setOrganization(user.organization ?? '');
    setPhone(user.phone ?? '');
    setAddress(user.address ?? '');
  }, [user.id, user.name, user.organization, user.phone, user.address]);

  useEffect(() => {
    let active = true;
    setLoadingContacts(true);
    apiRequest<{ contacts: PublicUser[] }>('/api/contacts', { token })
      .then((res) => {
        if (active) setContacts(res.contacts);
      })
      .catch(() => {
        if (active) setContacts([]);
      })
      .finally(() => {
        if (active) setLoadingContacts(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handlePhotoSelect = async (file: File | null) => {
    if (!file) return;
    setProfileErr(null);
    setProfileMsg(null);
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setProfileErr('Profile photo must be a PNG, JPG, or WEBP image.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setProfileErr('Profile photo must be 1 MB or smaller.');
      return;
    }

    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
            resolve(reader.result);
          } else {
            reject(new Error('Could not read selected photo.'));
          }
        };
        reader.onerror = () => reject(new Error('Could not read selected photo.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<{ user: PublicUser }>('/api/profile', {
        method: 'POST',
        token,
        body: { avatarDataUrl: dataUrl },
      });
      onUserUpdated(res.user);
      setProfileMsg('Profile photo updated.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to upload profile photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setProfileErr(null);
    setProfileMsg(null);
    setUploadingPhoto(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/profile', {
        method: 'POST',
        token,
        body: { avatarDataUrl: null },
      });
      onUserUpdated(res.user);
      setProfileMsg('Profile photo removed.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to remove photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/profile', {
        method: 'POST',
        token,
        body: {
          name,
          organization,
          phone,
          address,
        },
      });
      onUserUpdated(res.user);
      setProfileMsg('Profile & contact details saved successfully.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const getInitials = (fullName: string) =>
    fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'FF';

  const visibleContacts =
    roleFilter === 'all' ? contacts : contacts.filter((c) => c.role === roleFilter);

  return (
    <div className="space-y-8">
      {/* My Profile & Photo Card */}
      <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
        <div className="h-1.5 w-full bg-gradient-to-r from-teal-600 via-teal-500 to-violet-700" />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-6 border-b border-violet-100 pb-6">
            <div className="flex items-center gap-4">
              {user.avatarDataUrl ? (
                <img
                  src={user.avatarDataUrl}
                  alt={user.name}
                  className="w-20 h-20 rounded-full object-cover border-2 border-teal-500 shadow-xs shrink-0"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-teal-600 to-violet-700 text-white font-display font-bold text-2xl flex items-center justify-center shrink-0">
                  {getInitials(user.name)}
                </div>
              )}

              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">{user.name}</h1>
                <p className="text-xs font-semibold text-violet-700 capitalize mt-0.5">
                  {roleDisplayName(user.role)} Account · {user.organization || 'FinChain Member'}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 rounded-lg cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading…' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      disabled={uploadingPhoto}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handlePhotoSelect(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {user.avatarDataUrl && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => void handleRemovePhoto()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-500 space-y-1 max-w-xs">
              <p className="font-semibold text-slate-700">Testnet Wallet Address</p>
              <p className="font-mono text-violet-700 break-all">{user.walletAddress}</p>
            </div>
          </div>

          {profileErr && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-800">
              {profileErr}
            </div>
          )}
          {profileMsg && (
            <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-lg text-xs font-medium text-teal-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span>{profileMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  readOnly
                  value={user.email}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Phone Number (Visible for Contact)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Organization / Credit Pool
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="e.g. Horizon Credit Pool"
                  className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Address (Visible for Contact & Verification)
              </label>
              <textarea
                rows={2}
                maxLength={240}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, Locality, City, State & PIN Code"
                className="w-full px-3.5 py-2.5 text-sm border border-violet-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-violet-700 hover:from-teal-700 hover:to-violet-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingProfile ? 'Saving Profile…' : 'Save Contact Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Contact Directory to Reach Each Other */}
      <div className="bg-white border border-violet-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 bg-gradient-to-r from-teal-50/70 to-violet-50/70 border-b border-violet-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-violet-700" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Participant Contact Directory
              </h2>
              <p className="text-xs text-slate-600">
                Direct phone numbers, addresses, and emails to contact borrowers, lenders, or auditors.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-violet-200 rounded-lg">
            {(['all', 'lender', 'borrower', 'auditor'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                  roleFilter === r ? 'bg-violet-700 text-white' : 'text-slate-600 hover:text-violet-900'
                }`}
              >
                {r === 'all' ? 'All' : `${roleDisplayName(r)}s`}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {loadingContacts ? (
            <p className="text-sm text-slate-500">Loading participant contacts…</p>
          ) : visibleContacts.length === 0 ? (
            <p className="text-sm text-slate-500">
              No participant contacts available for this filter yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleContacts.map((person) => (
                <div
                  key={person.id}
                  className="p-4 border border-violet-200/80 rounded-xl bg-gradient-to-br from-white to-violet-50/30 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    {person.avatarDataUrl ? (
                      <img
                        src={person.avatarDataUrl}
                        alt={person.name}
                        className="w-12 h-12 rounded-full object-cover border border-teal-400 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-teal-600 to-violet-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {getInitials(person.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm text-slate-900 truncate">{person.name}</p>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded-md border ${
                            person.role === 'lender'
                              ? 'bg-violet-50 text-violet-800 border-violet-200'
                              : person.role === 'auditor'
                              ? 'bg-purple-50 text-purple-800 border-purple-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {roleDisplayName(person.role)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <Building2 className="w-3 h-3 shrink-0" />
                        <span>{person.organization || 'FinChain Member'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs border-t border-violet-100 pt-3">
                    <p className="flex items-center gap-2 text-slate-700">
                      <Phone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      {person.phone ? (
                        <a
                          href={`tel:${person.phone.replace(/\s+/g, '')}`}
                          className="font-semibold text-teal-800 hover:underline"
                        >
                          {person.phone}
                        </a>
                      ) : (
                        <span className="text-slate-400">Phone not provided yet</span>
                      )}
                    </p>
                    <p className="flex items-center gap-2 text-slate-700 truncate">
                      <Mail className="w-3.5 h-3.5 text-violet-700 shrink-0" />
                      <a href={`mailto:${person.email}`} className="hover:underline truncate">
                        {person.email}
                      </a>
                    </p>
                    <p className="flex items-start gap-2 text-slate-700">
                      <MapPin className="w-3.5 h-3.5 text-purple-700 shrink-0 mt-0.5" />
                      <span>{person.address || 'Address not provided yet'}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
