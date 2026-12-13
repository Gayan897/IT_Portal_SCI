export type HrOnboardingRole = 'ENTERER' | 'CERTIFIER' | 'AUTHORIZER' | 'IT_ADMIN' | 'NONE';

// Stage 1: Enterer Role (Anuki, Chenuki, Shavinda)
export const AUTHORIZED_HR_ONBOARDING_EMAILS = [
  'td@steradiancapital.com', // Anuki Wirasinha
  'ihr@steradiancapital.com', // Chenuki Harischandra
  'jr.hr@steradiancapital.com', // Imalka Shavinda
];

const HR_ENTERER_NAME_TOKENS = [
  ['anuki', 'wirasinha'],
  ['anuki', 'wirasingha'],
  ['chenuki', 'harischandra'],
  ['imalka', 'shavinda'],
  ['shavinda', 'wanniarachchi'],
];

// Stage 2: Certifier Role (Ruchini, Kavindu)
export const HR_CERTIFIER_EMAILS = [
  'ruchini@steradiancapital.com', // Dona Ruchini Sharmain Kumarapeli
  'kv@steradiancapital.com', // Kavindu Virajith Batuwangala
];

const HR_CERTIFIER_NAME_TOKENS = [
  ['ruchini', 'kumarapeli'],
  ['ruchini', 'sharmain'],
  ['kavindu', 'batuwangala'],
  ['kavindu', 'virajith'],
];

// Stage 3: Authorizer Role (Dilini - HOD HR)
export const HR_AUTHORIZER_EMAILS = [
  'hr@steradiancapital.com', // Kotte Hewa Dilini Wathsala De Silva
];

const HR_AUTHORIZER_NAME_TOKENS = [
  ['dilini', 'de silva'],
  ['dilini', 'wathsala'],
];

function matchesPerson(
  user: any,
  emails: string[],
  nameTokenGroups: string[][],
): boolean {
  const email = String(user?.email || '').trim().toLowerCase();
  if (email && emails.includes(email)) return true;

  const fullName = `${user?.displayName || ''} ${user?.firstName || ''} ${user?.lastName || ''}`.toLowerCase();
  return nameTokenGroups.some((tokens) => tokens.every((t) => fullName.includes(t)));
}

export function getHrOnboardingRole(user: any): HrOnboardingRole {
  if (!user) return 'NONE';
  if (user.role === 'SYSTEM_ADMIN' || user.role === 'IT_MANAGER') {
    return 'IT_ADMIN';
  }
  if (matchesPerson(user, HR_AUTHORIZER_EMAILS, HR_AUTHORIZER_NAME_TOKENS)) {
    return 'AUTHORIZER';
  }
  if (
    user.role === 'HOD' &&
    String(user.departmentName || '').toLowerCase().includes('human resource')
  ) {
    return 'AUTHORIZER';
  }
  if (matchesPerson(user, HR_CERTIFIER_EMAILS, HR_CERTIFIER_NAME_TOKENS)) {
    return 'CERTIFIER';
  }
  if (matchesPerson(user, AUTHORIZED_HR_ONBOARDING_EMAILS, HR_ENTERER_NAME_TOKENS)) {
    return 'ENTERER';
  }
  return 'NONE';
}

export function getHrOnboardingRoleLabel(role: HrOnboardingRole): string {
  switch (role) {
    case 'ENTERER':
      return 'HR Enterer (Data Entry)';
    case 'CERTIFIER':
      return 'HR Certifier';
    case 'AUTHORIZER':
      return 'HOD HR (Authorizer)';
    case 'IT_ADMIN':
      return 'IT Admin (Review & Asset Assignment)';
    default:
      return 'Unauthorized';
  }
}

export function isHrOnboardingAuthorized(user: any): boolean {
  return getHrOnboardingRole(user) !== 'NONE';
}
