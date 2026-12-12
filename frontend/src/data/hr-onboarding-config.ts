export const AUTHORIZED_HR_ONBOARDING_EMAILS = [
  'td@steradiancapital.com', // Anuki Wirasinha
  'ihr@steradiancapital.com', // Chenuki Harischandra
  'jr.hr@steradiancapital.com', // Imalka Shavinda
];

const AUTHORIZED_HR_NAME_TOKENS = [
  ['anuki', 'wirasinha'],
  ['anuki', 'wirasingha'],
  ['chenuki', 'harischandra'],
  ['imalka', 'shavinda'],
  ['shavinda', 'wanniarachchi'],
];

export function isHrOnboardingAuthorized(user: any): boolean {
  if (!user) return false;
  if (user.role === 'SYSTEM_ADMIN' || user.role === 'IT_MANAGER') {
    return true;
  }

  const email = String(user.email || '').trim().toLowerCase();
  if (email && AUTHORIZED_HR_ONBOARDING_EMAILS.includes(email)) {
    return true;
  }

  const fullName = `${user.displayName || ''} ${user.firstName || ''} ${user.lastName || ''}`.toLowerCase();
  return AUTHORIZED_HR_NAME_TOKENS.some((tokens) =>
    tokens.every((t) => fullName.includes(t)),
  );
}
