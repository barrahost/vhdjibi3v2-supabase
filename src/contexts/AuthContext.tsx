import { createContext, useContext, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getChurchId } from '../lib/churchId';
import { RoleService } from '../services/auth/roleService';
import type { Permission, Role, BaseRole } from '../types/permission.types';
import { ROLE_PERMISSIONS } from '../constants/roles';
import { getAllProfilePermissions } from '../types/businessProfile.types';
import type { BusinessProfileType } from '../types/businessProfile.types';
import { validatePhoneNumber } from '../utils/phoneValidation';
import { clearAssistantConversations } from '../lib/assistant';

// Helper : churchId courant depuis le hostname (même logique que ChurchContext)
function getCurrentChurchId(): string {
  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.startsWith('192.168.')) {
    return 'bergerie'; // dev → AGC
  }
  const parts = hostname.split('.');
  if (parts.length >= 3) {
    const subdomain = parts[0];
    if (subdomain === 'bergerie-adm') return ''; // super admin domain
    return subdomain; // 'bergerie' → AGC, autre slug → autre église
  }
  return ''; // root domain = super admin
}

/**
 * Stagiaire (rôle historique « intern ») sans profil métier : mêmes accès qu'un berger (suivi des âmes).
 * Sans cela, aucun droit ni menu ne lui était donné. Le rôle « intern » reste affiché (Stagiaire).
 */
function withInternAccess<T extends { role?: string; businessProfiles?: any[] }>(userData: T): T {
  if (userData?.role !== 'intern') return userData;
  // Profil berger (accueil, suivi des âmes) + profil stagiaire (évangélisation, rapport de son département)
  const profiles: any[] = Array.isArray(userData.businessProfiles) && userData.businessProfiles.length > 0
    ? [...userData.businessProfiles]
    : [{ type: 'shepherd', isActive: true, isPrimary: true }];
  if (!profiles.some((p) => p?.type === 'intern')) profiles.push({ type: 'intern', isActive: true, isPrimary: false });
  return { ...userData, businessProfiles: profiles };
}

// ---------------------------------------------------------------------------
// Mappers Supabase (snake_case) → camelCase
// ---------------------------------------------------------------------------
function mapUserRow(row: any) {
  return {
    id: row.id,
    uid: row.uid,
    fullName: row.full_name,
    nickname: row.nickname,
    email: row.email,
    phone: row.phone,
    role: row.role,
    roles: row.roles,
    businessProfiles: row.business_profiles,
    activeProfiles: row.active_profiles,
    defaultRoute: row.default_route || null,
    additionalMenus: row.additional_menus || [],
    location: row.location,
    coordinates: row.coordinates,
    photoUrl: row.photo_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAdminRow(row: any) {
  return {
    id: row.id,
    uid: row.uid,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AuthState {
  user: any | null;
  loading: boolean;
  userRole: Role | null;
  availableRoles: BaseRole[];
  activeRole: BaseRole | null;
  additionalMenus: string[];
  permissions: Permission[];
  login: (phone: string, password: string) => Promise<any>;
  logout: () => void;
}

const AuthContext = createContext<AuthState>({
  user: null,
  loading: false,
  userRole: null,
  availableRoles: [],
  activeRole: null,
  additionalMenus: [],
  permissions: [],
  login: async () => {},
  logout: () => {},
});

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    userRole: null,
    availableRoles: [],
    activeRole: null,
    additionalMenus: [],
    permissions: [],
    login: async () => null,
    logout: () => {},
  });

  // -------------------------------------------------------------------------
  // Restore session on mount
  // -------------------------------------------------------------------------
  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    if (!savedUser) {
      setState(prev => ({ ...prev, loading: false }));
      return;
    }

    const parsedUser = JSON.parse(savedUser);
    // Les anciennes versions gardaient le mot de passe dans le téléphone : on l'efface
    if (parsedUser && 'password' in parsedUser) {
      delete parsedUser.password;
      localStorage.setItem('user', JSON.stringify(parsedUser));
    }
    const loadPermissions = async () => {
      // Le compte est relu dans la base à chaque ouverture : un rôle, un profil ou des menus modifiés
      // depuis la connexion (ex. compte passé « stagiaire ») s'appliquent sans se déconnecter.
      let freshUser: any = parsedUser;
      if (parsedUser?.accountCollection !== 'admins' && parsedUser?.id) {
        try {
          const { data } = await supabase
            .from('users')
            .select('*') // toutes les colonnes : certaines n'existent pas dans toutes les bases ; mapUserRow ne garde jamais le mot de passe
            .eq('church_id', getChurchId())
            .eq('id', parsedUser.id)
            .limit(1);
          if (data && data.length > 0) freshUser = { ...parsedUser, ...mapUserRow(data[0]) };
        } catch (error) {
          console.error('Actualisation du compte :', error); // hors connexion : on garde le compte enregistré
        }
      }
      const userData = withInternAccess(freshUser);
      const additionalMenus: string[] = userData.additionalMenus || [];

      let availableRoles: BaseRole[] = [];
      let activeRole: BaseRole | null = null;
      let activePermissions: Permission[] = [];

      if (userData.businessProfiles && Array.isArray(userData.businessProfiles) && userData.businessProfiles.length > 0) {
        availableRoles = userData.businessProfiles.map((p: any) => p.type);

        // Plus de bascule de profil : tous les profils sont actifs en permanence
        // et les permissions sont l'union de toutes les casquettes.
        // activeRole devient le profil "principal" (dashboard d'accueil).
        const primary = userData.businessProfiles.find((p: any) => p.isPrimary);
        const primaryType = (primary?.type ?? userData.businessProfiles[0]?.type) as BusinessProfileType;

        userData.businessProfiles = userData.businessProfiles.map((p: any) => ({
          ...p,
          isActive: true,
        }));

        activePermissions = getAllProfilePermissions(userData.businessProfiles) as Permission[];
        activeRole = primaryType as BaseRole;
        localStorage.removeItem('activeProfileType');
        localStorage.setItem('user', JSON.stringify(userData));
      } else {
        if (userData.roles?.primary) {
          availableRoles.push(userData.roles.primary);
          if (userData.roles.secondary) availableRoles.push(...userData.roles.secondary);
        } else if (userData.role) {
          availableRoles.push(userData.role);
        }
        activeRole = userData.activeRole || (userData.role as BaseRole);
        activePermissions = getUserPermissions(activeRole as Role);
      }

      setState(prev => ({
        ...prev,
        user: userData,
        userRole: userData.role,
        availableRoles,
        activeRole,
        additionalMenus,
        permissions: activePermissions,
        loading: false,
      }));
    };

    loadPermissions();
  }, []);

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  const getUserPermissions = (role: Role): Permission[] => {
    const permissions = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
    return Array.isArray(permissions) ? [...permissions] : [];
  };

  // -------------------------------------------------------------------------
  // login()
  // -------------------------------------------------------------------------
  const login = async (phone: string, password: string) => {
    try {
      if (!phone || !password) throw new Error('Phone and password required');

      const phoneValidation = validatePhoneNumber(phone);
      if (!phoneValidation.isValid) {
        throw new Error(phoneValidation.error || 'Numéro de téléphone invalide');
      }

      const formattedPhone = phoneValidation.formattedNumber;
      const cleanPhone = phoneValidation.cleanNumber;
      const phoneCandidates = Array.from(new Set([formattedPhone, cleanPhone].filter(Boolean)));

      // ---------------------------------------------------------------
      // Séparation stricte par domaine :
      //   bergerie-adm.evdh.org → UNIQUEMENT table admins (super admin central)
      //   [slug].evdh.org        → UNIQUEMENT table users  (admin d'église)
      // ---------------------------------------------------------------
      const churchId = getCurrentChurchId();
      const isSuperAdminDomain = churchId === '';

      // Vérification du mot de passe DANS LA BASE (fonction app_login) : le téléphone ne reçoit jamais
      // de mot de passe, seulement le compte reconnu.
      const { data: result, error: loginError } = await supabase.rpc('app_login', {
        p_church_id: isSuperAdminDomain ? '' : churchId,
        p_phones: phoneCandidates,
        p_password: password,
      });
      if (loginError) {
        console.error('Login error:', loginError.message);
        throw new Error('Login unavailable');
      }
      if (!result?.ok) {
        if (result?.error === 'locked') throw new Error('Trop de tentatives : réessayez dans 15 minutes.');
        throw new Error(result?.error === 'not_found' ? 'User not found' : 'Invalid password');
      }
      const collectionName: 'users' | 'admins' = result.collection === 'admins' ? 'admins' : 'users';
      const matchedCandidate: { data: any; collectionName: 'users' | 'admins' } = {
        data: collectionName === 'admins' ? mapAdminRow(result.account) : mapUserRow(result.account),
        collectionName,
      };
      // Mot de passe par défaut : on proposera d'en choisir un personnel
      try {
        if (result.matchType === 'default') localStorage.setItem('suggest_password_change', '1');
        else localStorage.removeItem('suggest_password_change');
      } catch { /* ignore */ }

      // Compte reconnu (la date de dernière connexion est mise à jour par la base)
      const userData: any = { ...withInternAccess(matchedCandidate.data), accountCollection: matchedCandidate.collectionName };

      // Determine permissions (union de tous les profils détenus)
      let permissions: Permission[] = [];
      if (userData.businessProfiles && userData.businessProfiles.length > 0) {
        permissions = getAllProfilePermissions(userData.businessProfiles) as Permission[];
      } else {
        permissions = getUserPermissions(userData.role as Role);
      }

      const additionalMenus: string[] = userData.additionalMenus || [];

      // Build userToStore
      const userToStore: any = { ...userData };

      // Determine available roles & activeRole (profil principal, sans bascule)
      let availableRoles: BaseRole[] = [];
      let activeRole: BaseRole | null = null;

      if (userData.businessProfiles && Array.isArray(userData.businessProfiles) && userData.businessProfiles.length > 0) {
        availableRoles = userData.businessProfiles.map((p: any) => p.type as BaseRole);

        const primary = userData.businessProfiles.find((p: any) => p.isPrimary);
        const primaryType = (primary?.type ?? userData.businessProfiles[0]?.type) as BusinessProfileType;

        userToStore.businessProfiles = userData.businessProfiles.map((p: any) => ({
          ...p,
          isActive: true,
        }));

        activeRole = primaryType as BaseRole;
        localStorage.removeItem('activeProfileType');
      } else {
        availableRoles = userData.roles && Array.isArray(userData.roles)
          ? (userData.roles as BaseRole[])
          : [userData.role as BaseRole];
        activeRole = userData.role as BaseRole;
      }

      localStorage.setItem('user', JSON.stringify(userToStore));

      setState(prev => ({
        ...prev,
        user: userToStore,
        userRole: userToStore.role as Role,
        availableRoles,
        activeRole,
        additionalMenus,
        permissions,
        loading: false,
      }));

      return userToStore;
    } catch (error) {
      console.error('Login error:', error);
      throw error;
    }
  };

  // -------------------------------------------------------------------------
  // logout()
  // -------------------------------------------------------------------------
  const logout = () => {
    // Les conversations avec l'assistant restent sur l'appareil : on les efface en quittant le compte
    clearAssistantConversations();
    localStorage.removeItem('user');
    localStorage.removeItem('activeProfileType');
    localStorage.removeItem('suggest_password_change');
    setState({
      user: null,
      loading: false,
      userRole: null,
      availableRoles: [],
      activeRole: null,
      additionalMenus: [],
      permissions: [],
      login,
      logout,
    });
    navigate('/login');
  };

  // -------------------------------------------------------------------------
  return (
    <AuthContext.Provider value={{ ...state, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
