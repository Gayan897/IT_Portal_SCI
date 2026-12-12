export interface DeviceCategoryGroup {
  category: string;
  types: string[];
}

export const ASSET_DEVICE_CATEGORIES: DeviceCategoryGroup[] = [
  {
    category: 'Computers & Displays',
    types: ['Laptop', 'Desktop', 'Workstation', 'Monitor', 'Server'],
  },
  {
    category: 'Mobile & Telecom',
    types: ['Mobile Phone', 'Tablet'],
  },
  {
    category: 'Storage & Flash Drives',
    types: ['Pendrive', 'External Hard Drive'],
  },
  {
    category: 'Power & Chargers',
    types: ['Charger', 'Power Adapter', 'UPS'],
  },
  {
    category: 'Peripherals & Office',
    types: ['Keyboard', 'Mouse', 'Headset', 'Printer', 'Scanner', 'Router', 'Switch', 'Cable / Adapter', 'Other'],
  },
];

export const ALL_DEVICE_TYPE_OPTIONS: string[] = ASSET_DEVICE_CATEGORIES.flatMap((g) => g.types);

export interface DeviceTypeFieldConfig {
  kind: 'computer' | 'mobile' | 'storage' | 'charger' | 'monitor' | 'printer' | 'network' | 'peripheral';
  nameFieldLabel: string;
  namePlaceholder: string;
  modelPlaceholder: string;
  detailsPlaceholder: string;
  isMobile: boolean;
  showImeiAndMobileOptions: boolean;
  showProcessor: boolean;
  showHdd: boolean;
  hddLabel: string;
  hddPlaceholder: string;
  showSsd: boolean;
  ssdLabel: string;
  ssdPlaceholder: string;
  showRam: boolean;
  ramPlaceholder: string;
}

export function getDeviceTypeFieldConfig(deviceTypeRaw?: string): DeviceTypeFieldConfig {
  const dt = (deviceTypeRaw || '').trim();
  const lower = dt.toLowerCase();

  if (
    lower.includes('mobile') ||
    lower.includes('phone') ||
    lower.includes('smartphone')
  ) {
    return {
      kind: 'mobile',
      nameFieldLabel: 'Mobile Phone Name',
      namePlaceholder: 'e.g. Samsung Galaxy A54 / Reception Phone',
      modelPlaceholder: 'e.g. Samsung Galaxy S23 / iPhone 14',
      detailsPlaceholder: 'Color, network lock status, charger included, etc.',
      isMobile: true,
      showImeiAndMobileOptions: true,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: true,
      ssdLabel: 'Internal Storage',
      ssdPlaceholder: 'e.g. 128 GB / 256 GB',
      showRam: true,
      ramPlaceholder: 'e.g. 8 GB',
    };
  }

  if (lower.includes('tablet') || lower.includes('ipad')) {
    return {
      kind: 'mobile',
      nameFieldLabel: 'Tablet Name',
      namePlaceholder: 'e.g. iPad Air - Operations',
      modelPlaceholder: 'e.g. Apple iPad 10th Gen / Galaxy Tab',
      detailsPlaceholder: 'Wi-Fi / Cellular, cover, stylus included, etc.',
      isMobile: true,
      showImeiAndMobileOptions: true,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: true,
      ssdLabel: 'Internal Storage',
      ssdPlaceholder: 'e.g. 64 GB / 256 GB',
      showRam: true,
      ramPlaceholder: 'e.g. 4 GB / 8 GB',
    };
  }

  if (lower.includes('charger') || lower.includes('adapter') || lower.includes('ups')) {
    const labelPrefix = lower.includes('ups')
      ? 'UPS Name / VA Rating'
      : lower.includes('adapter')
      ? 'Adapter Name / Rating'
      : 'Charger Name / Wattage';
    return {
      kind: 'charger',
      nameFieldLabel: labelPrefix,
      namePlaceholder: lower.includes('ups')
        ? 'e.g. APC Back-UPS 650VA'
        : 'e.g. 65W USB-C Original Charger',
      modelPlaceholder: lower.includes('ups')
        ? 'e.g. APC BV650I'
        : 'e.g. HP 65W Smart Blue-Pin / Samsung 25W',
      detailsPlaceholder: 'Output wattage, connector/pin type, cable condition...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: false,
      ssdLabel: 'UPDATED SSD',
      ssdPlaceholder: '',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (lower.includes('pendrive') || lower.includes('flash') || lower.includes('usb')) {
    return {
      kind: 'storage',
      nameFieldLabel: 'Pendrive Name / Label',
      namePlaceholder: 'e.g. SanDisk Ultra 64GB USB 3.0',
      modelPlaceholder: 'e.g. SanDisk Cruzer Blade / Kingston DataTraveler',
      detailsPlaceholder: 'USB 3.0 / Type-C, color, cap / keychain attached...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: true,
      ssdLabel: 'Capacity (GB/TB)',
      ssdPlaceholder: 'e.g. 32 GB / 64 GB / 128 GB',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (lower.includes('external') || lower.includes('hard drive')) {
    return {
      kind: 'storage',
      nameFieldLabel: 'External Drive Name',
      namePlaceholder: 'e.g. Backup Drive - Accounts',
      modelPlaceholder: 'e.g. WD Elements / Seagate Expansion',
      detailsPlaceholder: 'USB 3.0 / Type-C, pouch/cable included...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: true,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: 'e.g. 1 TB / 2 TB',
      showSsd: true,
      ssdLabel: 'SSD Capacity',
      ssdPlaceholder: 'e.g. 500 GB / 1 TB (if SSD)',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (lower.includes('monitor') || lower.includes('display') || lower.includes('screen')) {
    return {
      kind: 'monitor',
      nameFieldLabel: 'Monitor Name / Size',
      namePlaceholder: 'e.g. Dell 24" Office Display',
      modelPlaceholder: 'e.g. Dell P2422H / HP E24 G4',
      detailsPlaceholder: 'Screen size, HDMI/DP/VGA cable included...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: false,
      ssdLabel: 'UPDATED SSD',
      ssdPlaceholder: '',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (lower.includes('printer') || lower.includes('scanner')) {
    return {
      kind: 'printer',
      nameFieldLabel: lower.includes('scanner') ? 'Scanner Name' : 'Printer Name / IP',
      namePlaceholder: 'e.g. Accounts LaserJet (192.168.1.50)',
      modelPlaceholder: 'e.g. HP LaserJet Pro M404dn / Canon LBP',
      detailsPlaceholder: 'Duplex, Wi-Fi / LAN, toner cartridge model...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: false,
      ssdLabel: 'UPDATED SSD',
      ssdPlaceholder: '',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (lower.includes('router') || lower.includes('switch')) {
    return {
      kind: 'network',
      nameFieldLabel: 'Network Device Hostname',
      namePlaceholder: 'e.g. Core Switch Floor 2 / Lobby AP',
      modelPlaceholder: 'e.g. MikroTik RB4011 / Cisco SG250',
      detailsPlaceholder: 'Ports count, management IP, rack location...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: false,
      ssdLabel: 'UPDATED SSD',
      ssdPlaceholder: '',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  if (
    lower.includes('keyboard') ||
    lower.includes('mouse') ||
    lower.includes('headset') ||
    lower.includes('cable') ||
    lower.includes('other')
  ) {
    return {
      kind: 'peripheral',
      nameFieldLabel: `${dt || 'Device'} Name`,
      namePlaceholder: `e.g. Wireless ${dt || 'Peripheral'}`,
      modelPlaceholder: 'e.g. Logitech MK270 / Dell KB216',
      detailsPlaceholder: 'Wired / Wireless, USB receiver / Bluetooth, condition...',
      isMobile: false,
      showImeiAndMobileOptions: false,
      showProcessor: false,
      showHdd: false,
      hddLabel: 'HDD GB/TB',
      hddPlaceholder: '',
      showSsd: false,
      ssdLabel: 'UPDATED SSD',
      ssdPlaceholder: '',
      showRam: false,
      ramPlaceholder: '',
    };
  }

  // Default: Computer / Laptop / Desktop / Workstation / Server
  return {
    kind: 'computer',
    nameFieldLabel: dt ? `${dt} / Computer Name` : 'Computer Name',
    namePlaceholder: 'e.g. LRI-081',
    modelPlaceholder: 'e.g. HP ProBook 450 G9 / Dell Optiplex',
    detailsPlaceholder: 'Hardware / configuration details',
    isMobile: false,
    showImeiAndMobileOptions: false,
    showProcessor: true,
    showHdd: true,
    hddLabel: 'HDD GB/TB',
    hddPlaceholder: 'e.g. 1 TB or N/A',
    showSsd: true,
    ssdLabel: 'UPDATED SSD',
    ssdPlaceholder: 'e.g. 512 GB NVMe',
    showRam: true,
    ramPlaceholder: 'e.g. 16 GB',
  };
}

export function getMobileOptionBadges(asset: any): string[] {
  const tags: string[] = [];
  if (asset.hasBackcover) tags.push('With Backcover');
  if (asset.hasTemperedGlass) tags.push('With Tempered Glass');
  if (asset.mobileSimStatus === 'WITH_SIM') {
    tags.push(asset.simNumber ? `With SIM (${asset.simNumber})` : 'With SIM');
  } else if (asset.mobileSimStatus === 'WITHOUT_SIM') {
    tags.push('Without SIM');
  }
  return tags;
}
