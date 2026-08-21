import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  Eye,
  EyeOff,
  AlertCircle,
  Check,
  Upload,
  Activity,
  LogIn,
  ShieldCheck,
  Building2,
  FileText,
  PencilLine,
} from 'lucide-react';
import UnsubscribeModal from './UnsubscribeModal';
import { SaveButton } from './ScopedActionButtons';
import { usePersistentState } from '../hooks/usePersistentState';
import { userProfileStorageKey } from '../lib/currentUser';
import { supabase } from '../lib/supabase';
import {
  SETTINGS_DATA_CHANGED_EVENT,
  isActiveLinkedOrganization,
  loadLinkedDirectoryUsers,
  reconcileOrganizationUserLinks,
  type LinkedOrganization,
  type SettingsAudience,
} from '../lib/linkedSettingsData';

interface ProfileSettingsProps {
  user: {
    role: string;
    name: string;
    email: string;
    phone: string;
  };
  onProfileSaved?: (profile: { fullName: string; email: string; phone: string; role: string }) => void;
}

interface ProfileErrors {
  fullName: string;
  email: string;
  phone: string;
}

interface PasswordErrors {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface TouchedFields {
  fullName: boolean;
  email: boolean;
  phone: boolean;
}

interface PasswordTouched {
  currentPassword: boolean;
  newPassword: boolean;
  confirmPassword: boolean;
}

export default function ProfileSettings({ user, onProfileSaved }: ProfileSettingsProps) {
  const normalizedUserEmail = user.email.trim().toLocaleLowerCase();
  const [storedProfile, setStoredProfile] = usePersistentState(userProfileStorageKey(user.email), {
    fullName: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
  });

  // Profile form state
  const [fullName, setFullName] = useState(storedProfile.fullName);
  const [email, setEmail] = useState(storedProfile.email);
  const [phone, setPhone] = useState(storedProfile.phone);
  const [role, setRole] = useState(storedProfile.role);
  const [internalUser, setInternalUser] = usePersistentState('finansu-harmonija:v7:internal-user-card', {
    sodraUser: '',
    sodraPassword: '',
    edsUser: '',
    edsPassword: '',
    profileImage: '',
    organizationLogo: '',
    lastLogin: '2026-08-11 09:14',
    loginHistory: [
      { date: '2026-08-11 09:14', device: 'Chrome · Vilnius', status: 'Successful' },
      { date: '2026-08-08 16:42', device: 'Chrome · Vilnius', status: 'Successful' },
      { date: '2026-08-05 08:57', device: 'Safari · Kaunas', status: 'Successful' },
    ],
  });
  const [profileAudience, setProfileAudience] = useState<SettingsAudience>(() =>
    loadLinkedDirectoryUsers('Internal users').some(
      directoryUser => directoryUser.email?.trim().toLocaleLowerCase() === normalizedUserEmail,
    )
      ? 'Internal users'
      : 'External users',
  );
  const [assignedOrganizations, setAssignedOrganizations] = useState<string[]>([]);
  const [showSodraPassword, setShowSodraPassword] = useState(false);
  const [showEdsPassword, setShowEdsPassword] = useState(false);

  // Original values for tracking changes
  const [originalProfile, setOriginalProfile] = useState({
    ...storedProfile,
  });

  // Display state (what shows in banner)
  const [displayProfile, setDisplayProfile] = useState({
    role: storedProfile.role,
    name: storedProfile.fullName,
    email: storedProfile.email,
    phone: storedProfile.phone,
  });

  const [touched, setTouched] = useState<TouchedFields>({
    fullName: false,
    email: false,
    phone: false,
  });

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState<PasswordTouched>({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);

  // Security toggles
  const [emailNotifications, setEmailNotifications] = usePersistentState('finansu-harmonija:v7:profile-email-notifications', false);
  const [phoneNotifications, setPhoneNotifications] = usePersistentState('finansu-harmonija:v7:profile-phone-notifications', false);
  const [dualAuth, setDualAuth] = usePersistentState('finansu-harmonija:v7:profile-dual-auth', false);
  const [reportNotifications, setReportNotifications] = usePersistentState('finansu-harmonija:v7:profile-report-notifications', true);

  // Unsubscribe modal state
  const [showUnsubscribeModal, setShowUnsubscribeModal] = useState(false);
  const [pendingToggleOff, setPendingToggleOff] = useState<(() => void) | null>(null);

  // Validation functions
  const validateEmail = (email: string): string => {
    if (!email.trim()) {
      return 'Email is required';
    }
    if (!email.includes('@')) {
      return 'Email must contain @ symbol';
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return 'Please enter a valid email address';
    }
    return '';
  };

  const validatePhone = (phone: string): string => {
    if (!phone.trim()) {
      return '';
    }
    const phoneRegex = /^[\d\s\-+()]+$/;
    if (!phoneRegex.test(phone) || phone.replace(/\D/g, '').length < 8) {
      return 'Please enter a valid phone number';
    }
    return '';
  };

  const validateFullName = (name: string): string => {
    if (!name.trim()) {
      return 'Full name is required';
    }
    if (name.trim().length < 2) {
      return 'Name must be at least 2 characters';
    }
    return '';
  };

  const validateCurrentPassword = (password: string): string => {
    if (!password) {
      return 'Current password is required';
    }
    return '';
  };

  const validateNewPassword = (password: string): string => {
    if (!password) {
      return 'New password is required';
    }
    if (password.length < 6) {
      return 'Password must be at least 6 characters';
    }
    return '';
  };

  const validateConfirmPassword = (confirm: string, newPass: string): string => {
    if (!confirm) {
      return 'Please confirm your password';
    }
    if (confirm !== newPass) {
      return 'Passwords do not match';
    }
    return '';
  };

  // Profile errors
  const profileErrors: ProfileErrors = useMemo(() => ({
    fullName: touched.fullName ? validateFullName(fullName) : '',
    email: touched.email ? validateEmail(email) : '',
    phone: touched.phone ? validatePhone(phone) : '',
  }), [fullName, email, phone, touched]);

  // Password errors
  const passwordErrors: PasswordErrors = useMemo(() => ({
    currentPassword: passwordTouched.currentPassword ? validateCurrentPassword(currentPassword) : '',
    newPassword: passwordTouched.newPassword ? validateNewPassword(newPassword) : '',
    confirmPassword: passwordTouched.confirmPassword ? validateConfirmPassword(confirmPassword, newPassword) : '',
  }), [currentPassword, newPassword, confirmPassword, passwordTouched]);

  // Check if profile has changes
  const hasProfileChanges = useMemo(() => {
    return (
      fullName !== originalProfile.fullName ||
      email !== originalProfile.email ||
      phone !== originalProfile.phone ||
      role !== originalProfile.role
    );
  }, [fullName, email, phone, role, originalProfile]);

  // Check if profile is valid
  const isProfileValid = useMemo(() => {
    return (
      validateFullName(fullName) === '' &&
      validateEmail(email) === '' &&
      validatePhone(phone) === ''
    );
  }, [fullName, email, phone]);

  // Check if password form is valid and has changes
  const isPasswordValid = useMemo(() => {
    return (
      validateCurrentPassword(currentPassword) === '' &&
      validateNewPassword(newPassword) === '' &&
      validateConfirmPassword(confirmPassword, newPassword) === '' &&
      newPassword.length > 0
    );
  }, [currentPassword, newPassword, confirmPassword]);

  // Handle blur for profile fields
  const handleProfileBlur = (field: keyof TouchedFields) => {
    setTouched(prev => ({ ...prev, [field]: true }));
  };

  // Handle blur for password fields
  const handlePasswordBlur = (field: keyof PasswordTouched) => {
    setPasswordTouched(prev => ({ ...prev, [field]: true }));
  };

  // Save profile
  const handleSaveProfile = async () => {
    setTouched({ fullName: true, email: true, phone: true });

    if (!isProfileValid) {
      return;
    }

    setIsSavingProfile(true);
    setProfileSaved(false);

    // Simulating API call
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Update display profile (banner)
    setDisplayProfile({
      role,
      name: fullName,
      email,
      phone,
    });

    // Update original values
    setOriginalProfile({
      fullName,
      email,
      phone,
      role,
    });
    setStoredProfile({ fullName, email, phone, role });
    onProfileSaved?.({ fullName, email, phone, role });

    setIsSavingProfile(false);
    setProfileSaved(true);
    setTouched({ fullName: false, email: false, phone: false });

    // Hide success message after 3 seconds
    setTimeout(() => setProfileSaved(false), 3000);
  };

  // Save password
  const handleSavePassword = async () => {
    setPasswordTouched({
      currentPassword: true,
      newPassword: true,
      confirmPassword: true,
    });

    if (!isPasswordValid) {
      return;
    }

    setIsSavingPassword(true);
    setPasswordSaved(false);

    // Simulating API call
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Clear password fields after save
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordTouched({
      currentPassword: false,
      newPassword: false,
      confirmPassword: false,
    });

    setIsSavingPassword(false);
    setPasswordSaved(true);

    // Hide success message after 3 seconds
    setTimeout(() => setPasswordSaved(false), 3000);
  };

  // Handle notification toggle - show confirmation when trying to disable
  const handleReportNotificationsToggle = () => {
    if (reportNotifications) {
      // Trying to turn OFF - show confirmation modal
      setPendingToggleOff(() => () => setReportNotifications(false));
      setShowUnsubscribeModal(true);
    } else {
      // Turning ON - no confirmation needed
      setReportNotifications(true);
    }
  };

  const handleUnsubscribeConfirm = () => {
    if (pendingToggleOff) {
      pendingToggleOff();
    }
    setShowUnsubscribeModal(false);
    setPendingToggleOff(null);
  };

  const handleUnsubscribeCancel = () => {
    setShowUnsubscribeModal(false);
    setPendingToggleOff(null);
  };

  const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || '—';
  const lastName = nameParts.slice(1).join(' ') || '—';
  const isInternalUser = profileAudience === 'Internal users';
  const assignedRoleCount = role
    .split(',')
    .map(item => item.trim())
    .filter(Boolean).length;

  const syncProfileRelationships = useCallback(async () => {
    const internalUsers = loadLinkedDirectoryUsers('Internal users');
    const externalUsers = loadLinkedDirectoryUsers('External users');
    const audience: SettingsAudience = internalUsers.some(
      directoryUser => directoryUser.email?.trim().toLocaleLowerCase() === normalizedUserEmail,
    )
      ? 'Internal users'
      : 'External users';
    const { data } = await supabase.from('companies').select('*');
    const organizations = ((data ?? []) as LinkedOrganization[]).filter(
      isActiveLinkedOrganization,
    );
    const { users, assignments } = reconcileOrganizationUserLinks(
      organizations,
      audience,
      false,
    );
    const directoryUser = users.find(
      item => item.email?.trim().toLocaleLowerCase() === normalizedUserEmail,
    );
    const names = directoryUser
      ? organizations
          .filter(organization => assignments.get(organization.id)?.has(directoryUser.id))
          .map(organization => organization.name)
      : [];
    setProfileAudience(audience);
    setAssignedOrganizations(names);
  }, [normalizedUserEmail]);

  useEffect(() => {
    void syncProfileRelationships();
    const handleSettingsChange = () => void syncProfileRelationships();
    window.addEventListener(SETTINGS_DATA_CHANGED_EVENT, handleSettingsChange);
    window.addEventListener('storage', handleSettingsChange);
    return () => {
      window.removeEventListener(SETTINGS_DATA_CHANGED_EVENT, handleSettingsChange);
      window.removeEventListener('storage', handleSettingsChange);
    };
  }, [syncProfileRelationships]);

  const handleImageUpload = (field: 'profileImage' | 'organizationLogo', file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setInternalUser(current => ({ ...current, [field]: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const readOnlyInputClass = 'w-full h-[42px] px-3.5 border border-[#D3E1EC] rounded-lg bg-[#F5F8FB] text-sm font-medium text-[#536B86] cursor-not-allowed';
  const inputClass = 'w-full h-[42px] px-3.5 border border-[#D3E1EC] rounded-lg text-sm font-medium text-[#10233A] focus:outline-none focus:border-main-blue transition-colors';

  return (
    <div className="w-full min-w-0 flex-1 bg-[#FCFCFD] p-5 sm:p-8 xl:p-10 2xl:p-14 flex flex-col gap-6 xl:gap-8 min-h-full">
      {/* Header */}
      <div className="flex items-end gap-4">
        <h1 className="text-[30px] sm:text-[36px] font-semibold text-[#10233A] leading-tight sm:leading-[46px]">
          Profile settings
        </h1>
      </div>

      {/* User info banner */}
      <div className="w-full bg-white border border-[#D3E1EC] rounded-lg p-4">
        <div className="w-full bg-[#F6F7FF] rounded p-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[12px] font-medium text-[#10233A]">Role</span>
            <span className="text-[12px] text-[#10233A]">{displayProfile.role}</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[12px] font-medium text-[#10233A]">Name</span>
            <span className="text-[12px] text-[#10233A]">{displayProfile.name}</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[12px] font-medium text-[#10233A]">Email</span>
            <span className="text-[12px] text-[#10233A] break-all">{displayProfile.email}</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[12px] font-medium text-[#10233A]">Phone</span>
            <span className="text-[12px] text-[#10233A]">{displayProfile.phone}</span>
          </div>
        </div>
      </div>

      {/* Success messages */}
      {profileSaved && (
        <div className="w-fit px-4 py-2 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2">
          <Check size={16} className="text-green-600" />
          <span className="text-sm text-green-700">Profile updated successfully</span>
        </div>
      )}
      {passwordSaved && (
        <div className="w-fit px-4 py-2 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2">
          <Check size={16} className="text-green-600" />
          <span className="text-sm text-green-700">Password changed successfully</span>
        </div>
      )}

      {/* Settings cards */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-6 xl:gap-8 items-start">
        {/* Internal user / Meso accountant card */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6F86A1]">{profileAudience}</p>
              <h2 className="mt-1 text-[22px] font-semibold text-[#10233A]">{isInternalUser ? 'Meso accountant card' : 'Organization user card'}</h2>
              <p className="mt-1 text-sm text-[#7288A3]">Service provider profile and integration credentials.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">First name <span className="text-red-500">*</span></label>
                <input type="text" value={firstName} readOnly className={readOnlyInputClass} />
                <p className="text-xs text-[#879BB1]">Managed by the Meso administrator.</p>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">Last name <span className="text-red-500">*</span></label>
                <input type="text" value={lastName} readOnly className={readOnlyInputClass} />
                <p className="text-xs text-[#879BB1]">Managed by the Meso administrator.</p>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">Email <span className="text-red-500">*</span></label>
                <input type="email" value={email} readOnly className={readOnlyInputClass} />
                <p className="text-xs text-[#879BB1]">Used to sign in. Managed by the administrator.</p>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">Phone</label>
                <div className="relative">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onBlur={() => handleProfileBlur('phone')}
                    className={`w-full h-[42px] px-3.5 py-[11px] pr-10 border rounded-lg text-sm font-medium text-[#10233A] placeholder:text-[#A1B6C6] focus:outline-none transition-colors ${
                      profileErrors.phone
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-[#D3E1EC] focus:border-main-blue'
                    }`}
                  />
                  {profileErrors.phone && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <AlertCircle size={18} className="text-red-500" />
                    </div>
                  )}
                </div>
                {profileErrors.phone && (
                  <p className="text-xs text-red-500">{profileErrors.phone}</p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">Position <span className="text-red-500">*</span></label>
                <input type="text" value={role} readOnly className={readOnlyInputClass} />
                <p className="text-xs text-[#879BB1]">Managed by the Meso administrator.</p>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">Company/-ies</label>
                <div className="min-h-[42px] px-2.5 py-2 border border-[#D3E1EC] rounded-lg bg-[#F5F8FB] flex flex-wrap gap-2">
                  {assignedOrganizations.map(organization => (
                    <span key={organization} className="px-2.5 py-1 rounded-md border border-[#D3E1EC] bg-white text-xs font-medium text-[#536B86]">{organization}</span>
                  ))}
                  {assignedOrganizations.length === 0 && (
                    <span className="px-1 py-1 text-xs font-medium text-[#879BB1]">No organizations assigned</span>
                  )}
                </div>
                <p className="text-xs text-[#879BB1]">Organizations assigned for administration and visibility.</p>
              </div>
            </div>

            <SaveButton
              onClick={handleSaveProfile}
              disabled={!hasProfileChanges || !isProfileValid || isSavingProfile}
              className="w-full"
            >
              {isSavingProfile ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Saving...
                </span>
              ) : (
                'Save'
              )}
            </SaveButton>
          </div>
        </div>

        {/* Government integrations */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-[22px] font-semibold text-[#10233A]">Government integrations</h2>
              <p className="mt-1 text-sm text-[#7288A3]">Optional credentials for SODRA and VMI (EDS) API connections.</p>
            </div>

            <div className="grid grid-cols-1 gap-5">
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">SODRA username</label>
                <input
                  value={internalUser.sodraUser}
                  onChange={event => setInternalUser(current => ({ ...current, sodraUser: event.target.value }))}
                  placeholder="Enter SODRA username"
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">SODRA password</label>
                <div className="relative">
                  <input
                    type={showSodraPassword ? 'text' : 'password'}
                    value={internalUser.sodraPassword}
                    onChange={event => setInternalUser(current => ({ ...current, sodraPassword: event.target.value }))}
                    placeholder="Enter SODRA password"
                    className={`${inputClass} pr-11`}
                  />
                  <button type="button" aria-label="Show SODRA password" onClick={() => setShowSodraPassword(value => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7288A3]">
                    {showSodraPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">VMI (EDS) username</label>
                <input
                  value={internalUser.edsUser}
                  onChange={event => setInternalUser(current => ({ ...current, edsUser: event.target.value }))}
                  placeholder="Enter VMI (EDS) username"
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">VMI (EDS) password</label>
                <div className="relative">
                  <input
                    type={showEdsPassword ? 'text' : 'password'}
                    value={internalUser.edsPassword}
                    onChange={event => setInternalUser(current => ({ ...current, edsPassword: event.target.value }))}
                    placeholder="Enter VMI (EDS) password"
                    className={`${inputClass} pr-11`}
                  />
                  <button type="button" aria-label="Show VMI password" onClick={() => setShowEdsPassword(value => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7288A3]">
                    {showEdsPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Profile and organization branding */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-[22px] font-semibold text-[#10233A]">Profile & branding</h2>
              <p className="mt-1 text-sm text-[#7288A3]">Images are stored with the profile and used in the system.</p>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-lg bg-[#F8FAFC] border border-[#E3ECF3]">
              <div className="w-16 h-16 rounded-full bg-[#E8F2F7] overflow-hidden flex items-center justify-center text-lg font-semibold text-main-blue shrink-0">
                {internalUser.profileImage ? <img src={internalUser.profileImage} alt="Profile" className="w-full h-full object-cover" /> : `${firstName[0] || ''}${lastName[0] || ''}`}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#10233A]">Profile photo</p>
                <p className="text-xs text-[#879BB1] mt-0.5">PNG or JPG image.</p>
                <label className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-main-blue cursor-pointer hover:text-[#006F91]">
                  <Upload size={16} /> Upload photo
                  <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={event => handleImageUpload('profileImage', event.target.files?.[0])} />
                </label>
              </div>
            </div>

            {!isInternalUser && (
              <div className="flex items-center gap-4 p-4 rounded-lg bg-[#F8FAFC] border border-[#E3ECF3]">
                <div className="w-24 h-16 rounded-lg bg-white border border-[#D3E1EC] overflow-hidden flex items-center justify-center shrink-0">
                  {internalUser.organizationLogo ? <img src={internalUser.organizationLogo} alt="Organization logo" className="max-w-full max-h-full object-contain p-2" /> : <Building2 size={26} className="text-[#8CA1B7]" />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#10233A]">Organization logo</p>
                  <p className="text-xs text-[#879BB1] mt-0.5">Used in reports and documents.</p>
                  <label className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-main-blue cursor-pointer hover:text-[#006F91]">
                    <Upload size={16} /> Upload logo
                    <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={event => handleImageUpload('organizationLogo', event.target.files?.[0])} />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Password Card */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <h2 className="text-[22px] font-semibold text-[#10233A]">
              Password
            </h2>

            <div className="flex flex-col gap-6">
              {/* Current Password */}
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">
                  Current password
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    onBlur={() => handlePasswordBlur('currentPassword')}
                    placeholder="Enter current password"
                    className={`w-full h-[42px] px-3.5 py-[11px] pr-16 border rounded-lg text-sm font-medium text-[#10233A] placeholder:text-[#A1B6C6] focus:outline-none transition-colors ${
                      passwordErrors.currentPassword
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-[#D3E1EC] focus:border-main-blue'
                    }`}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {passwordErrors.currentPassword && (
                      <AlertCircle size={16} className="text-red-500" />
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      className="text-[#7288A3] hover:text-[#10233A] transition-colors"
                    >
                      {showCurrentPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                {passwordErrors.currentPassword && (
                  <p className="text-xs text-red-500">{passwordErrors.currentPassword}</p>
                )}
              </div>

              {/* New Password */}
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">
                  New password
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    onBlur={() => handlePasswordBlur('newPassword')}
                    placeholder="Enter new password"
                    className={`w-full h-[42px] px-3.5 py-[11px] pr-16 border rounded-lg text-sm font-medium text-[#10233A] placeholder:text-[#A1B6C6] focus:outline-none transition-colors ${
                      passwordErrors.newPassword
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-[#D3E1EC] focus:border-main-blue'
                    }`}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {passwordErrors.newPassword && (
                      <AlertCircle size={16} className="text-red-500" />
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="text-[#7288A3] hover:text-[#10233A] transition-colors"
                    >
                      {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                {passwordErrors.newPassword && (
                  <p className="text-xs text-red-500">{passwordErrors.newPassword}</p>
                )}
              </div>

              {/* Confirm New Password */}
              <div className="flex flex-col gap-2">
                <label className="text-sm font-semibold text-[#10233A]">
                  Confirm new password
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    onBlur={() => handlePasswordBlur('confirmPassword')}
                    placeholder="Confirm new password"
                    className={`w-full h-[42px] px-3.5 py-[11px] pr-16 border rounded-lg text-sm font-medium text-[#10233A] placeholder:text-[#A1B6C6] focus:outline-none transition-colors ${
                      passwordErrors.confirmPassword
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-[#D3E1EC] focus:border-main-blue'
                    }`}
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {passwordErrors.confirmPassword && (
                      <AlertCircle size={16} className="text-red-500" />
                    )}
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="text-[#7288A3] hover:text-[#10233A] transition-colors"
                    >
                      {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                {passwordErrors.confirmPassword && (
                  <p className="text-xs text-red-500">{passwordErrors.confirmPassword}</p>
                )}
              </div>
            </div>

            <SaveButton
              onClick={handleSavePassword}
              disabled={!isPasswordValid || isSavingPassword}
              className="w-full"
            >
              {isSavingPassword ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Saving...
                </span>
              ) : (
                'Save'
              )}
            </SaveButton>
          </div>
        </div>

        {/* Security Card */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <h2 className="text-[22px] font-semibold text-[#10233A]">
              Security
            </h2>

            {/* Authorization notifications */}
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-[#10233A]">
                Authorization notifications
              </h3>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-[#7288A3]">Email</span>
                  <button
                    onClick={() => setEmailNotifications(!emailNotifications)}
                    className={`w-[30px] h-[18px] rounded-full transition-colors relative ${
                      emailNotifications ? 'bg-main-blue' : 'bg-[#A1B6C6]'
                    }`}
                  >
                    <span
                      className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${
                        emailNotifications ? 'right-[2px]' : 'left-[2px]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-[#7288A3]">Phone</span>
                  <button
                    onClick={() => setPhoneNotifications(!phoneNotifications)}
                    className={`w-[30px] h-[18px] rounded-full transition-colors relative ${
                      phoneNotifications ? 'bg-main-blue' : 'bg-[#A1B6C6]'
                    }`}
                  >
                    <span
                      className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${
                        phoneNotifications ? 'right-[2px]' : 'left-[2px]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Dual authentication */}
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-[#10233A]">
                Dual authentication
              </h3>

              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-[#7288A3]">Enable</span>
                <button
                  onClick={() => setDualAuth(!dualAuth)}
                  className={`w-[30px] h-[18px] rounded-full transition-colors relative ${
                    dualAuth ? 'bg-main-blue' : 'bg-[#A1B6C6]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${
                      dualAuth ? 'right-[2px]' : 'left-[2px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Notifications Card */}
        <div className="min-w-0 bg-white border border-[#D3E1EC] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col gap-6">
            <h2 className="text-[22px] font-semibold text-[#10233A]">
              Notifications
            </h2>

            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-[#10233A]">
                Reports
              </h3>

              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-[#7288A3]">
                  Report name notification
                </span>
                <button
                  onClick={handleReportNotificationsToggle}
                  className={`w-[30px] h-[18px] rounded-full transition-colors relative ${
                    reportNotifications ? 'bg-main-blue' : 'bg-[#A1B6C6]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${
                      reportNotifications ? 'right-[2px]' : 'left-[2px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics and control */}
      <section className="bg-white border border-[#D3E1EC] rounded-lg p-6">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6F86A1]">Analytics & control</p>
            <h2 className="mt-1 text-[22px] font-semibold text-[#10233A]">User activity overview</h2>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#F2F8FB] border border-[#D8E8F1] text-right">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[#7288A3]">Last login</p>
            <p className="mt-0.5 text-sm font-semibold text-[#10233A]">{internalUser.lastLogin}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Created documents', value: '48', icon: FileText },
            { label: 'Edited documents', value: '126', icon: PencilLine },
            { label: 'Assigned organizations', value: String(assignedOrganizations.length), icon: Building2 },
            { label: 'Assigned roles', value: String(assignedRoleCount), icon: ShieldCheck },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-lg border border-[#DCE7EF] bg-[#FAFCFD] p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-[#EAF4F8] flex items-center justify-center text-main-blue"><Icon size={19} /></span>
              <div>
                <p className="text-2xl font-semibold text-[#10233A] leading-none">{value}</p>
                <p className="mt-1.5 text-xs text-[#7288A3]">{label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="rounded-lg border border-[#DCE7EF] overflow-hidden">
            <div className="px-4 py-3 bg-[#F7FAFC] border-b border-[#E3ECF3] flex items-center gap-2">
              <Activity size={17} className="text-main-blue" />
              <h3 className="text-sm font-semibold text-[#10233A]">Activity log</h3>
            </div>
            <div className="divide-y divide-[#ECF1F5]">
              {[
                ['2026-08-11 10:22', 'Updated client information', 'John Brick UAB'],
                ['2026-08-11 09:48', 'Edited invoice document', 'INV-2026-0042'],
                ['2026-08-08 17:03', 'Created document', 'EXP-003'],
              ].map(([date, action, object]) => (
                <div key={`${date}-${action}`} className="grid grid-cols-[128px_1fr_auto] gap-3 px-4 py-3 text-xs items-center">
                  <span className="text-[#7288A3] whitespace-nowrap">{date}</span>
                  <span className="font-medium text-[#10233A]">{action}</span>
                  <span className="text-[#536B86] truncate max-w-[150px]">{object}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE7EF] overflow-hidden">
            <div className="px-4 py-3 bg-[#F7FAFC] border-b border-[#E3ECF3] flex items-center gap-2">
              <LogIn size={17} className="text-main-blue" />
              <h3 className="text-sm font-semibold text-[#10233A]">Login history</h3>
            </div>
            <div className="divide-y divide-[#ECF1F5]">
              {internalUser.loginHistory.map(entry => (
                <div key={`${entry.date}-${entry.device}`} className="grid grid-cols-[128px_1fr_auto] gap-3 px-4 py-3 text-xs items-center">
                  <span className="text-[#7288A3] whitespace-nowrap">{entry.date}</span>
                  <span className="font-medium text-[#10233A]">{entry.device}</span>
                  <span className="inline-flex items-center gap-1.5 text-[#2D7C58]"><span className="w-1.5 h-1.5 rounded-full bg-[#34B27B]" />{entry.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE7EF] p-4">
            <div className="flex items-center gap-2 mb-3"><ShieldCheck size={17} className="text-main-blue" /><h3 className="text-sm font-semibold text-[#10233A]">Permissions & roles</h3></div>
            <div className="flex flex-wrap gap-2">
              {[role, 'Document approver', 'Documents: CREATE · READ · UPDATE', 'Companies: READ · UPDATE'].map(item => (
                <span key={item} className="px-2.5 py-1.5 rounded-md bg-[#F2F7FA] border border-[#DCE7EF] text-xs font-medium text-[#536B86]">{item}</span>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE7EF] p-4">
            <div className="flex items-center gap-2 mb-3"><Building2 size={17} className="text-main-blue" /><h3 className="text-sm font-semibold text-[#10233A]">Assigned organizations</h3></div>
            <div className="divide-y divide-[#ECF1F5]">
              {assignedOrganizations.map(organization => (
                <div key={organization} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between text-sm">
                  <span className="font-medium text-[#10233A]">{organization}</span>
                  <span className="text-xs text-[#7288A3]">{role || 'Assigned user'}</span>
                </div>
              ))}
              {assignedOrganizations.length === 0 && (
                <p className="py-2 text-sm text-[#879BB1]">No organizations assigned</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Unsubscribe Confirmation Modal */}
      <UnsubscribeModal
        isOpen={showUnsubscribeModal}
        reportName={fullName}
        onConfirm={handleUnsubscribeConfirm}
        onCancel={handleUnsubscribeCancel}
      />
    </div>
  );
}
