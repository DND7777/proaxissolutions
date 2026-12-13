// Shared by the browser app and the Netlify functions. Keep it dependency-free.
// eTenders mixes two category lists (its own "Supplies: ..." names and ISIC industry names),
// so Bid Desk folds both into a short list of plain-language groups a business owner can pick from.
// Order matters: the first group whose pattern matches wins.

export const PROVINCES = [
  'Eastern Cape', 'Free State', 'Gauteng', 'KwaZulu-Natal', 'Limpopo',
  'Mpumalanga', 'North West', 'Northern Cape', 'Western Cape', 'National',
];

export const GROUPS = [
  { id: 'media', label: 'Events, arts and media', test: /broadcast|motion picture|arts|entertainment|recreation|sports|creative|libraries|museums/i },
  { id: 'it', label: 'IT, software and telecoms', test: /computer|information|telecom|programming/i },
  { id: 'electrical', label: 'Electrical and energy', test: /electric/i },
  { id: 'water', label: 'Water, sewerage and waste', test: /water|sewerage|waste|remediation/i },
  { id: 'cleaning', label: 'Cleaning, security and gardens', test: /cleaning|security services|security and investigation|services to buildings|landscape/i },
  { id: 'construction', label: 'Construction and civil works', test: /construction|civil|services: building|architectural|engineering activities/i },
  { id: 'transport', label: 'Transport, vehicles and travel', test: /transport|travel|courier|postal|warehousing|motor vehicles|rental and leasing/i },
  { id: 'health', label: 'Health and medical', test: /health|medical/i },
  { id: 'education', label: 'Education and training', test: /education/i },
  { id: 'agri', label: 'Agriculture', test: /agricultur/i },
  { id: 'food', label: 'Catering, food and accommodation', test: /food|perishable|accommodation/i },
  { id: 'printing', label: 'Stationery, printing and publishing', test: /stationery|printing|publishing/i },
  { id: 'clothing', label: 'Clothing and textiles', test: /clothing|textile|footwear/i },
  { id: 'professional', label: 'Professional and financial services', test: /professional|consultancy|legal|accounting|financial|insurance|advertising|market research|scientific|employment|head offices|office administrative/i },
  { id: 'supplies', label: 'General supplies and manufacturing', test: /supplies|manufactur|wholesale|disposals/i },
  { id: 'other', label: 'Other services', test: /./ },
];

export const GROUP_IDS = GROUPS.map((g) => g.id);

export const groupFor = (category) => {
  const c = String(category || '').trim();
  if (!c) return 'other';
  return GROUPS.find((g) => g.test.test(c)).id;
};

export const groupLabel = (id) => (GROUPS.find((g) => g.id === id) || GROUPS[GROUPS.length - 1]).label;

// Allowed values for the "closing within" filter, in days.
export const WITHIN = [7, 14, 30];
export const PAGE_SIZE = 25;
