export interface DepartmentInfo {
  name: string;
  hod: string;
  isConfirmed: boolean;
}

export interface CompanyStructure {
  id: string;
  name: string;
  departments: DepartmentInfo[];
  isConfirmationRequired?: boolean;
}

export const COMPANY_DEPARTMENT_DATA: CompanyStructure[] = [
  {
    id: 'sci',
    name: 'SCI',
    departments: [
      { name: 'Administration', hod: 'R G Dushmantha Kasun / Nishanthini Maheshan', isConfirmed: true },
      { name: 'Corporate Finance & Research', hod: 'Dilum Dahanayaka', isConfirmed: true },
      { name: 'Digital Marketing', hod: 'Dalawathumulla Gamage Mithu Nirmana', isConfirmed: true },
      { name: 'Human Resource', hod: 'Kotte Hewa Dilini Wathsala De Silva', isConfirmed: true },
      { name: 'IT', hod: 'Hariharan Wijayasekaran', isConfirmed: true },
      { name: 'Legal', hod: 'Upamalika Liyanage Samarasooriya', isConfirmed: true },
      { name: 'Maintenance', hod: 'Uggalla Arachchige Anura Pathmanatha', isConfirmed: true },
      { name: 'Operations', hod: 'Snell Caine Rodrigo', isConfirmed: true },
      { name: 'Planning & Development', hod: 'Mohamed Hussain Mohamed Fohaadd / Hondamuni Aaron Amantha Francis De Soyza', isConfirmed: true },
      { name: 'Sales & Lettings', hod: 'Jayasundara Mudiyanse Ishara Udayangi / Panthiyage Nadeera Hiroshini Fernando', isConfirmed: true },
      { name: 'Sales W15', hod: 'Natasha Ranmali Induruwana', isConfirmed: true },
      { name: 'Accounts', hod: 'Not specified', isConfirmed: false },
      { name: 'Finance', hod: 'Not specified', isConfirmed: false },
      { name: 'Marketing', hod: 'Not specified', isConfirmed: false },
      { name: 'Security', hod: 'Not specified', isConfirmed: false },
      { name: 'Events – W15', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'mulberry',
    name: 'Mulberry',
    departments: [
      {
        name: 'Operations',
        hod: 'Mohomed Arooz Razik / Nasurulla Rifky Ahamed',
        isConfirmed: true,
      },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'lrd',
    name: 'LRD',
    departments: [
      { name: 'House Keeping', hod: 'Kurukula Suriya Pradeep Asanka Fernando', isConfirmed: true },
      { name: 'Operations', hod: 'Hettiarachchillage Udesh Heshan Hettiarachchi', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'amtrad',
    name: 'Amtrad',
    departments: [
      {
        name: 'Factory',
        hod: 'Senarath Appuhamilage Nayana Deepthi Senarath / Ganehi Achchi Kankanamalage Kaman Indrjith Ganehiarachchi',
        isConfirmed: true,
      },
      { name: 'Head Office', hod: 'Kariyawasam Haputantri Gamage Sumanarathne', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-weligama',
    name: 'W15 Weligama',
    departments: [
      {
        name: 'Food & Beverage',
        hod: 'Rathnaweera Patabendige Nimesh Navodya Rathnaweera / Doluwarawatta Gamage Gayan Indika',
        isConfirmed: true,
      },
      { name: 'Front Office', hod: 'Upeka Dilhani Manawaduge', isConfirmed: true },
      { name: 'Maintenance', hod: 'Jude Gayan Suraweera', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-lake-gregory',
    name: 'W15 Lake Gregory',
    departments: [
      { name: 'Operations', hod: 'Soundhararajan Mahendraraj', isConfirmed: true },
      { name: 'Other Departments', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-hanthana',
    name: 'W15 Hanthana',
    departments: [
      { name: 'Administration', hod: 'Mohomed Mafaz Nihas Mohideen', isConfirmed: true },
      { name: 'Housekeeping', hod: 'Galkotuwe Gedara Pradeep Senevirathne', isConfirmed: true },
      { name: 'Kitchen', hod: 'Rasika Priyankara Karunarathne', isConfirmed: true },
      { name: 'Maintenance', hod: 'Saiman Pererage Janaka Perera / Aandi Kumarasingham', isConfirmed: true },
      { name: 'Operations', hod: 'Hapugahange Seewali Sidath Ranasinghe', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'hq-by-w15',
    name: 'HQ by W15',
    departments: [
      { name: 'F&B', hod: 'Colombo Thanthrige Tharindu Madushanka', isConfirmed: true },
      { name: 'Kitchen', hod: 'Galagedara Thilina Dilanjaya', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-ambuluwawa',
    name: 'W15 Ambuluwawa',
    departments: [
      { name: 'Housekeeping', hod: 'Herath Mudiyanselage Buddhika Anuradha Eriyagolla', isConfirmed: true },
      { name: 'Kitchen', hod: 'Arumathantrilage Bandula Welarathne', isConfirmed: true },
      { name: 'Maintenance', hod: 'Namminge Nuwan Priyalal Gunawardana', isConfirmed: true },
      { name: 'Management', hod: 'Tuan Suresh Haniff Sheriff', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-hiriketiya',
    name: 'W15 Hiriketiya',
    departments: [
      { name: 'Kitchen', hod: 'Galpoththa Hewage Chanaka Pushpakumara Jayantha De Silva', isConfirmed: true },
      { name: 'Maintenance', hod: 'Udara Sampath Jayasuriya', isConfirmed: true },
      { name: 'Other Departments', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'ceylon-unfiltered',
    name: 'Ceylon Unfiltered',
    departments: [
      { name: 'Sales & Marketing', hod: 'Weerasinghe Rajendrea Acharilage Asanka Udara Weerasinghe', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'sathutu-nivahana',
    name: 'Sathutu Nivahana',
    departments: [
      { name: 'Real Estate', hod: 'Amarasinghe Arachchilage Sadna Dhanushka Amarasinghe', isConfirmed: true },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  // Companies with unconfirmed department heads in workbook
  {
    id: 'w15-ahangama',
    name: 'W15 Ahangama',
    isConfirmationRequired: true,
    departments: [
      { name: 'General / Operations', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'w15-glenfall',
    name: 'W15 Glenfall',
    isConfirmationRequired: true,
    departments: [
      { name: 'General / Operations', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'hulftsdrop',
    name: 'Hulftsdrop',
    isConfirmationRequired: true,
    departments: [
      { name: 'General / Operations', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'onally-holdings',
    name: 'Onally Holdings',
    isConfirmationRequired: true,
    departments: [
      { name: 'General / Operations', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
  {
    id: 'lee-hedges',
    name: 'Lee Hedges',
    isConfirmationRequired: true,
    departments: [
      { name: 'General / Operations', hod: 'Not specified', isConfirmed: false },
      { name: 'Other Department', hod: 'Not specified', isConfirmed: false },
    ],
  },
];

export const getCompanyByName = (name: string): CompanyStructure | undefined => {
  return COMPANY_DEPARTMENT_DATA.find((c) => c.name.toLowerCase() === name.toLowerCase());
};

export const getDepartmentInfo = (companyName: string, deptName: string): DepartmentInfo | undefined => {
  const company = getCompanyByName(companyName);
  if (!company) return undefined;
  return company.departments.find((d) => d.name.toLowerCase() === deptName.toLowerCase());
};
