/**
 * Company Logo Resolver
 * Returns the official company logo URL based on the company name.
 */
export function getCompanyLogoUrl(companyName?: string): string {
  if (!companyName) return '/logos/docx-logo.png';
  const name = companyName.toLowerCase();
  if (name.includes('amtrad')) return '/logos/amtrad.png';
  if (name.includes('mulberry')) return '/logos/mulberry.png';
  if (name.includes('hq')) return '/logos/hq-colombo.png';
  if (name.includes('w15')) return '/logos/w15-collection.png';
  if (name.includes('lrd') || name.includes('lanka')) return '/logos/lanka-realty.svg';
  if (name.includes('steradian') || name.includes('sci')) return '/logos/docx-logo.png';
  return '/logos/docx-logo.png';
}

export function getCompanyDisplayName(companyName?: string): string {
  if (!companyName) return 'Steradian Capital Investments';
  const name = companyName.toLowerCase();
  if (name.includes('amtrad')) return 'AMTRAD';
  if (name.includes('mulberry')) return 'Mulberry Residence';
  if (name.includes('hq')) return 'HQ Colombo';
  if (name.includes('w15')) return 'W15 Collection';
  if (name.includes('lrd') || name.includes('lanka')) return 'Lanka Realty Development';
  if (name.includes('sci') || name.includes('steradian')) return 'Steradian Capital Investments';
  return companyName;
}
