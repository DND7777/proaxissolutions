// Fixed lists used by the Bid Desk app.

export const docTypes = [
  { id: 'cipc', name: 'Company registration (CIPC)', help: 'Your CoR 14.3 certificate from CIPC.', expires: false },
  { id: 'csd', name: 'CSD registration report', help: 'The summary report with your MAAA supplier number.', expires: true },
  { id: 'tax', name: 'Tax compliance status (SARS)', help: 'The tax compliance status PIN letter from eFiling.', expires: true },
  { id: 'bbbee', name: 'B-BBEE certificate or sworn affidavit', help: 'Small businesses can use the EME sworn affidavit.', expires: true },
  { id: 'bank', name: 'Bank confirmation letter', help: 'Stamped by your bank, not older than three months.', expires: true },
  { id: 'ids', name: 'Directors’ ID copies', help: 'Certified copies of every director’s ID.', expires: false },
];

export const forms = [
  { id: 'sbd1', name: 'SBD 1', title: 'Invitation to bid', help: 'Your company details and contact person.' },
  { id: 'sbd4', name: 'SBD 4', title: 'Bidder’s disclosure', help: 'Whether anyone in your business works for the state.' },
  { id: 'sbd61', name: 'SBD 6.1', title: 'Preference points claim', help: 'The specific goals you claim points for.' },
  { id: 'price', name: 'SBD 3.1', title: 'Pricing schedule', help: 'Your prices for each item in the tender.' },
];

// Preferential Procurement Regulations, 2022: 80/20 or 90/10 points systems.
export const SYSTEMS = { '80/20': { price: 80, goals: 20 }, '90/10': { price: 90, goals: 10 } };

// Starting points only. Each tender sets its own specific goals and points; the user copies them
// from the tender document and can change every row.
export const GOAL_PRESETS = {
  '80/20': [
    { label: '51% or more owned by black people', points: 10 },
    { label: '51% or more owned by women', points: 4 },
    { label: '51% or more owned by youth', points: 4 },
    { label: 'Business based in a rural area or township', points: 2 },
  ],
  '90/10': [
    { label: '51% or more owned by black people', points: 5 },
    { label: '51% or more owned by women', points: 2 },
    { label: '51% or more owned by youth', points: 2 },
    { label: 'Business based in a rural area or township', points: 1 },
  ],
};

export const MAX_ROWS = 100;
export const COMPANY_FIELDS = ['name', 'reg', 'csd', 'taxPin', 'bbbee', 'contact', 'phone', 'email', 'address', 'province'];
