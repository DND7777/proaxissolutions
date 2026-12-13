// Bid Desk prototype: sample data only. Nothing here is a real tender, company or document.
// Closing dates are set relative to the day the demo is opened, so it never looks stale.
window.BD_DATA = (() => {
  const day = 86400000;
  const today = new Date(); today.setHours(17, 0, 0, 0);
  const inDays = (n) => new Date(today.getTime() + n * day).toISOString();

  const goalsStandard = [
    { id: 'black', label: '51% or more owned by black people', points: 10 },
    { id: 'women', label: '51% or more owned by women', points: 4 },
    { id: 'youth', label: '51% or more owned by youth', points: 4 },
    { id: 'rural', label: 'Business based in a rural area or township', points: 2 },
  ];
  const goalsEme = [
    { id: 'eme', label: 'Exempted micro enterprise (EME) or QSE', points: 10 },
    { id: 'black', label: '51% or more owned by black people', points: 6 },
    { id: 'disability', label: '51% or more owned by people with disabilities', points: 4 },
  ];

  const tenders = [
    { id: 't01', number: 'SAMPLE/GDE/2027/041', title: 'Supply and install laptops for 12 district offices', dept: 'Example Department of Education', province: 'Gauteng', category: 'IT equipment', closes: inDays(9), briefing: 'Not compulsory', value: 'Under R1 million', system: '80/20', fit: 'Your category: IT equipment', goals: goalsStandard,
      items: [{ d: 'Laptop, 14 inch, 16 GB memory', q: 60 }, { d: 'Laptop bag', q: 60 }, { d: 'On-site installation, per office', q: 12 }] },
    { id: 't02', number: 'SAMPLE/COJ/2027/118', title: 'Website rebuild and two years of hosting', dept: 'Example Metro Municipality', province: 'Gauteng', category: 'Software and web', closes: inDays(15), briefing: 'Online, 5 days before closing', value: 'R1 million to R5 million', system: '80/20', fit: 'Your category: software and web', goals: goalsStandard,
      items: [{ d: 'Website design and build', q: 1 }, { d: 'Hosting and support, per month', q: 24 }] },
    { id: 't03', number: 'SAMPLE/KZN-H/2027/007', title: 'Network cabling at three clinics', dept: 'Example Department of Health', province: 'KwaZulu-Natal', category: 'IT equipment', closes: inDays(4), briefing: 'Compulsory site visit', value: 'Under R1 million', system: '80/20', fit: 'Your category: IT equipment', goals: goalsEme,
      items: [{ d: 'Cabling and termination, per clinic', q: 3 }, { d: 'Network switch, 24 port', q: 3 }] },
    { id: 't04', number: 'SAMPLE/WC-T/2027/022', title: 'Automate supplier invoice capturing', dept: 'Example Provincial Treasury', province: 'Western Cape', category: 'Software and web', closes: inDays(21), briefing: 'Not compulsory', value: 'R1 million to R5 million', system: '80/20', fit: 'Your category: software and web', goals: goalsStandard,
      items: [{ d: 'Set-up and configuration', q: 1 }, { d: 'Training session, per group', q: 4 }, { d: 'Support, per month', q: 12 }] },
    { id: 't05', number: 'SAMPLE/LIM-A/2027/063', title: 'IT support for regional offices, 36 months', dept: 'Example Department of Agriculture', province: 'Limpopo', category: 'IT support', closes: inDays(12), briefing: 'Compulsory, in person', value: 'R5 million to R50 million', system: '80/20', fit: 'Your category: IT support', goals: goalsEme,
      items: [{ d: 'Monthly support retainer', q: 36 }, { d: 'Call-out outside hours, per visit', q: 20 }] },
    { id: 't06', number: 'SAMPLE/EC-S/2027/015', title: 'Online learner registration system', dept: 'Example TVET College', province: 'Eastern Cape', category: 'Software and web', closes: inDays(27), briefing: 'Not compulsory', value: 'Under R1 million', system: '80/20', fit: 'Your category: software and web', goals: goalsStandard,
      items: [{ d: 'System build', q: 1 }, { d: 'Staff training, per day', q: 3 }] },
    { id: 't07', number: 'SAMPLE/MP-P/2027/031', title: 'Printers and toner for licensing centres', dept: 'Example Department of Transport', province: 'Mpumalanga', category: 'IT equipment', closes: inDays(6), briefing: 'Not compulsory', value: 'Under R1 million', system: '80/20', fit: 'Your category: IT equipment', goals: goalsEme,
      items: [{ d: 'Laser printer, A4', q: 25 }, { d: 'Toner cartridge', q: 200 }] },
    { id: 't08', number: 'SAMPLE/FS-M/2027/009', title: 'Helpdesk and asset register system', dept: 'Example Local Municipality', province: 'Free State', category: 'IT support', closes: inDays(18), briefing: 'Online, 7 days before closing', value: 'R1 million to R5 million', system: '80/20', fit: 'Your category: IT support', goals: goalsStandard,
      items: [{ d: 'Software licence, per year', q: 3 }, { d: 'Asset tagging, per item', q: 1500 }] },
    { id: 't09', number: 'SAMPLE/NW-H/2027/044', title: 'Clinic booking text messages, 24 months', dept: 'Example Department of Health', province: 'North West', category: 'Software and web', closes: inDays(33), briefing: 'Not compulsory', value: 'R1 million to R5 million', system: '80/20', fit: 'Your category: software and web', goals: goalsEme,
      items: [{ d: 'Platform set-up', q: 1 }, { d: 'Text messages, per 1000', q: 400 }] },
    { id: 't10', number: 'SAMPLE/NC-E/2027/012', title: 'Tablets for school readers programme', dept: 'Example Department of Education', province: 'Northern Cape', category: 'IT equipment', closes: inDays(2), briefing: 'Not compulsory', value: 'Under R1 million', system: '80/20', fit: 'Your category: IT equipment', goals: goalsStandard,
      items: [{ d: 'Tablet, 10 inch, with cover', q: 300 }] },
  ];

  const docTypes = [
    { id: 'cipc', name: 'Company registration (CIPC)', help: 'Your CoR 14.3 certificate from CIPC.', expires: false },
    { id: 'csd', name: 'CSD registration report', help: 'The summary report with your MAAA supplier number.', expires: true },
    { id: 'tax', name: 'Tax compliance status (SARS)', help: 'The tax compliance status PIN letter from eFiling.', expires: true },
    { id: 'bbbee', name: 'B-BBEE certificate or sworn affidavit', help: 'Small businesses can use the EME sworn affidavit.', expires: true },
    { id: 'bank', name: 'Bank confirmation letter', help: 'Stamped by your bank, not older than three months.', expires: true },
    { id: 'ids', name: 'Directors’ ID copies', help: 'Certified copies of every director’s ID.', expires: false },
  ];

  const forms = [
    { id: 'sbd1', name: 'SBD 1', title: 'Invitation to bid', help: 'Your company details and contact person.' },
    { id: 'sbd4', name: 'SBD 4', title: 'Bidder’s disclosure', help: 'Whether anyone in your business works for the state.' },
    { id: 'sbd61', name: 'SBD 6.1', title: 'Preference points claim', help: 'The specific goals you claim points for.' },
    { id: 'price', name: 'SBD 3.1', title: 'Pricing schedule', help: 'Your prices for each item in the tender.' },
  ];

  const seed = () => ({
    version: 1,
    company: {
      name: 'Example Trading (Pty) Ltd', reg: '2024/000000/07', csd: 'MAAA0000000', taxPin: 'SAMPLE-PIN',
      bbbee: 'Level 1 (EME affidavit)', contact: 'Example Contact', phone: '010 000 0000', email: 'tenders@example.com',
      address: '1 Example Street, Johannesburg, 2001', province: 'Gauteng',
    },
    docs: {
      cipc: { file: 'sample-cor14-3.pdf', size: 184000, uploaded: inDays(-40), expires: '', sample: true },
      tax: { file: 'sample-tax-pin.pdf', size: 96000, uploaded: inDays(-20), expires: inDays(19).slice(0, 10), sample: true },
      bbbee: { file: 'sample-eme-affidavit.jpg', size: 1240000, uploaded: inDays(-300), expires: inDays(-3).slice(0, 10), sample: true },
    },
    bids: {
      t02: { created: inDays(-2), status: 'preparing', forms: { sbd1: { done: true }, sbd4: { done: true } } },
    },
  });

  return { tenders, docTypes, forms, seed, today };
})();
