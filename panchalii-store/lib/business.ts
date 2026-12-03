// Single source for business facts used by checkout and the policy pages.
// Values in [square brackets] are placeholders and render highlighted until replaced.
export const BUSINESS = {
  brand: 'Panchalii',
  legalName: '[Registered business name]',
  address: '[Registered business address, City, State – PIN]',
  email: 'hello@panchalii.in',
  phone: '[+91 phone number]',
  whatsapp: '919989271328', // country code, no + ; also receives WhatsApp orders
  gstin: '', // leave empty if not registered
  hours: 'Monday to Saturday, 10 am – 7 pm IST',
  website: 'panchalii.in',
  grievanceOfficer: '[Grievance officer name]',
  jurisdiction: '[City], India',

  freeShippingAbove: 999,
  shippingFee: 99,
  dispatchTime: '1–2 business days',
  deliveryTime: '5–7 business days',
  returnWindowDays: 7,
  damageReportHours: 48,
  refundTime: '5–7 business days',

  socials: {
    instagram: '',
    facebook: '',
    pinterest: '',
    youtube: '',
  },

  policiesUpdated: '24 November 2026',
} as const;

export const isPlaceholder = (value: string) => value.startsWith('[') && value.endsWith(']');
